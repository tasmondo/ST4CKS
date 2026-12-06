/**
 * Builds the standalone demo into dist/standalone: a static, serverless
 * copy of the app in demo mode that runs entirely in the browser.
 *
 *   npm run demo:standalone                    (self-contained)
 *   npm run demo:standalone -- --google-fonts  (fonts from Google Fonts; for the artifact)
 *
 * - data.json: catalogue views (crates, archive, releases, playlist
 *   candidates) from DemoCatalogRepository, admin data, and the integration
 *   status a credential-free demo deployment reports.
 * - fixtures.json: the fictional fixture sources, so "Run ingestion" can run
 *   the real adapters and pipeline in the browser.
 * - app bundle: the shared components with small shims for next/link,
 *   next/navigation and next/dynamic (standalone/shims), and hash routing.
 * - app.css: the same Tailwind build as the app; plus artwork and demo audio.
 *
 * No credentials are read: every integration env var is cleared first.
 */
import { cpSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";
import { build } from "esbuild";
import postcss from "postcss";
import tailwind from "@tailwindcss/postcss";

const ROOT = process.cwd();
const OUT = path.join(ROOT, "dist/standalone");

// A credential-free demo: never pick up a developer's .env values.
for (const k of Object.keys(process.env)) if (/^(CR4TES_|NEXT_PUBLIC_SUPABASE|SUPABASE_|SPOTIFY_|META_|TOKEN_|CRON_|DATABASE_URL|ENABLE_)/.test(k)) delete process.env[k];

async function main() {
  const { DemoCatalogRepository } = await import("@/lib/database/demo-repository");
  const { loadDemoCatalog } = await import("@/lib/database/demo-catalog");
  const { demoDuplicates } = await import("@/lib/database/demo-admin");
  const { getIntegrationStatus, getSimulation, flags } = await import("@/lib/config/env");
  const { spotifyScopes } = await import("@/providers/spotify/pkce");
  const { pickAdminCatalog } = await import("@/components/admin/admin-data");

  const repo = new DemoCatalogRepository();
  const catalog = loadDemoCatalog();
  const current = await repo.getCurrentCrate();
  if (!current) throw new Error("demo catalogue has no current crate");
  const archive = await repo.listArchive();
  const crates: Record<string, unknown> = {};
  const candidates: Record<string, unknown> = {};
  for (const a of archive) {
    crates[a.week.id] = await repo.getCrate(a.week.id);
    candidates[a.week.id] = (await repo.getPlaylistCandidates(a.week.id)).map(({ recordingId, releaseId }) => ({ recordingId, releaseId }));
  }
  const releases: Record<string, unknown> = {};
  for (const r of catalog.releases) {
    if (!/^rel_[0-9a-z]+$/i.test(r.id)) throw new Error(`release id ${r.id} can't be hash-routed`);
    releases[r.id] = await repo.getRelease(r.id);
  }
  const data = {
    builtAt: new Date().toISOString(),
    integrations: getIntegrationStatus().integrations,
    simulation: getSimulation(),
    scopes: spotifyScopes({ playback: flags.spotifyPlayback }),
    currentWeekId: current.week.id,
    crates,
    archive,
    candidates,
    releases,
    admin: { catalog: pickAdminCatalog(catalog), duplicates: await demoDuplicates(path.join(ROOT, "fixtures/demo")), integrations: getIntegrationStatus().integrations },
  };
  if (!data.simulation.enabled) throw new Error("standalone build must run in demo mode");

  rmSync(OUT, { recursive: true, force: true });
  mkdirSync(OUT, { recursive: true });
  // Asset paths become relative, so the page works from any base URL.
  const json = JSON.stringify(data).replaceAll('"/artwork/', '"artwork/').replaceAll('"/demo-audio/', '"demo-audio/');
  writeFileSync(path.join(OUT, "data.json"), json);

  const srcDir = path.join(ROOT, "fixtures/demo/sources");
  const files: Record<string, string> = {};
  for (const dir of readdirSync(srcDir)) for (const f of readdirSync(path.join(srcDir, dir))) files[`${dir}/${f}`] = readFileSync(path.join(srcDir, dir, f), "utf8");
  const read = (f: string) => JSON.parse(readFileSync(path.join(ROOT, "fixtures/demo", f), "utf8"));
  writeFileSync(path.join(OUT, "fixtures.json"), JSON.stringify({ shops: read("shops.json"), sources: read("sources.json"), files }));

  const shim = (f: string) => path.join(ROOT, "standalone/shims", f);
  await build({
    entryPoints: { app: path.join(ROOT, "standalone/main.tsx") },
    outdir: path.join(OUT, "assets"),
    bundle: true,
    splitting: true,
    format: "esm",
    platform: "browser",
    target: "es2022",
    jsx: "automatic",
    minify: true,
    legalComments: "none",
    chunkNames: "chunk-[hash]",
    define: { "process.env.NODE_ENV": '"production"', "process.env": "{}" },
    alias: { "next/link": shim("next-link.tsx"), "next/navigation": shim("next-navigation.ts"), "next/dynamic": shim("next-dynamic.tsx"), "server-only": shim("server-only.ts"), cheerio: "cheerio/slim" },
    logLevel: "warning",
  });

  const cssIn = path.join(ROOT, "app/globals.css");
  const css = await postcss([tailwind({ base: ROOT })]).process(readFileSync(cssIn, "utf8"), { from: cssIn });
  // Fonts: by default the @fontsource woff2 files ship next to the page, so the build makes no outside
  // requests. With --google-fonts (used for the claude.ai artifact) the same IBM Plex families load from
  // Google Fonts instead, and no font binaries are included.
  const googleFonts = process.argv.includes("--google-fonts");
  let cssOut: string;
  if (googleFonts) {
    cssOut = css.css.replace(/@font-face\s*\{[^}]*@fontsource[^}]*\}/g, "");
  } else {
    mkdirSync(path.join(OUT, "fonts"), { recursive: true });
    cssOut = css.css
      .replace(/,\s*url\(\.\.\/node_modules\/@fontsource\/[^)]+\.woff\)\s*format\(["']woff["']\)/g, "")
      .replace(/url\(\.\.\/node_modules\/(@fontsource\/[^/]+\/files\/([^)]+\.woff2))\)/g, (_m, rel: string, file: string) => {
        cpSync(path.join(ROOT, "node_modules", rel), path.join(OUT, "fonts", file));
        return `url(fonts/${file})`;
      });
  }
  if (/node_modules/.test(cssOut)) throw new Error("app.css still references node_modules");
  writeFileSync(path.join(OUT, "app.css"), cssOut);

  cpSync(path.join(ROOT, "public/artwork"), path.join(OUT, "artwork"), { recursive: true });
  cpSync(path.join(ROOT, "public/demo-audio"), path.join(OUT, "demo-audio"), { recursive: true });
  cpSync(path.join(ROOT, "public/icons/icon.svg"), path.join(OUT, "icon.svg"));

  writeFileSync(
    path.join(OUT, "index.html"),
    `<!DOCTYPE html>
<html lang="en-GB">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="theme-color" content="#111213">
<meta name="robots" content="noindex">
<title>CR4TES demo</title>
<link rel="icon" href="icon.svg" type="image/svg+xml">
${googleFonts ? '<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=IBM+Plex+Mono:wght@400;500&family=IBM+Plex+Sans:wght@400;500;600;700&display=swap">\n' : ""}<link rel="stylesheet" href="app.css">
</head>
<body class="min-h-dvh">
<div id="boot" class="grid min-h-dvh place-items-center p-6 text-center">
  <div>
    <p class="text-2xl font-semibold tracking-[0.2em] text-sleeve">CR4TES</p>
    <p class="mt-2 text-sm text-ink-muted">Standalone demo: fictional shops, releases and original audio. Runs entirely in this page.</p>
    <p id="boot-status" class="mt-4 text-sm text-alloy" role="status">Loading the catalogue…</p>
  </div>
</div>
<div id="root"></div>
<script type="module" src="assets/app.js"></script>
</body>
</html>
`,
  );
  if (googleFonts) console.log("fonts: IBM Plex from Google Fonts (--google-fonts)");
  const size = (d: string): number => readdirSync(d, { withFileTypes: true }).reduce((n, e) => n + (e.isDirectory() ? size(path.join(d, e.name)) : readFileSync(path.join(d, e.name)).length), 0);
  console.log(`standalone demo written to dist/standalone (${(size(OUT) / 1024 / 1024).toFixed(1)} MB, current week ${data.currentWeekId})`);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
