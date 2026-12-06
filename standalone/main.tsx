/**
 * Standalone CR4TES demo: the real app components, bundled for the browser
 * with no server. Catalogue views and admin data are precomputed at build
 * time (scripts/build-standalone.ts) from the demo repository; "Run
 * ingestion" runs the real adapters and pipeline here, over bundled fixtures.
 * Demo mode only: nothing is live, and simulated services are labelled.
 */
import { Component, StrictMode, useEffect, useMemo, type ReactNode } from "react";
import { createRoot } from "react-dom/client";
import type { ArchiveEntry, CrateView, ReleaseView } from "@/types/view";
import type { AdminData } from "@/components/admin/admin-data";
import type { DemoIngestionSummary } from "@/features/ingestion/demo-core";
import { AppHeader } from "@/components/shell/AppHeader";
import { MobileNav } from "@/components/shell/MobileNav";
import { MiniPlayer } from "@/components/shell/MiniPlayer";
import { OfflineIndicator } from "@/components/shell/OfflineIndicator";
import { SimulationBridge } from "@/components/simulation/SimulationBridge";
import { CrateWorkspace } from "@/components/discover/CrateWorkspace";
import { ArchiveList } from "@/components/archive/ArchiveList";
import { ReleasePage } from "@/components/release/ReleasePage";
import { TurntablePage } from "@/components/deck/TurntablePage";
import { CollectionView } from "@/components/collection/CollectionView";
import { SettingsScreen } from "@/components/ui/SettingsScreen";
import { SimAccountView } from "@/components/simulation/SimAccountView";
import { AdminScreens } from "@/components/admin/AdminScreens";
import { DemoGuidePage } from "@/components/simulation/DemoGuidePage";
import { EmptyState } from "@/components/ui/EmptyState";
import { useCollection } from "@/stores/collection";
import { parseHash, pendingFragment, setPendingFragment, useHash, type Route } from "./routes";

export interface StandaloneData {
  builtAt: string;
  integrations: AdminData["integrations"];
  simulation: { enabled: boolean; account: boolean; musicService: boolean; admin: boolean };
  scopes: string[];
  currentWeekId: string;
  crates: Record<string, CrateView>;
  archive: ArchiveEntry[];
  candidates: Record<string, Array<{ recordingId: string; releaseId: string }>>;
  releases: Record<string, ReleaseView>;
  admin: AdminData;
}

async function runIngestionInBrowser(enabledOverrides: Record<string, boolean>): Promise<DemoIngestionSummary> {
  const [{ runDemoIngestionFrom, summariseDemoIngestion }, { createMemoryFixtureFetcher }, fixtures] = await Promise.all([
    import("@/features/ingestion/demo-core"),
    import("@/providers/sources/memory-fixture-fetcher"),
    fetch("fixtures.json").then((r) => {
      if (!r.ok) throw new Error("fixtures unavailable");
      return r.json();
    }),
  ]);
  const r = await runDemoIngestionFrom({ shops: fixtures.shops, sources: fixtures.sources, fetcher: createMemoryFixtureFetcher(fixtures.files) }, { enabledOverrides });
  return summariseDemoIngestion(r);
}

const TITLES: Record<Route["view"], string> = {
  discover: "Weekly Digs",
  crate: "Crate",
  archive: "Archive",
  release: "Release",
  turntable: "Turntable",
  collection: "Collection",
  settings: "Settings",
  account: "Demo account",
  admin: "Admin",
  demo: "Demo guide",
  "not-found": "Not found",
};

function View({ route, data }: { route: Route; data: StandaloneData }) {
  const sorted = useMemo(() => [...data.archive].sort((a, b) => a.week.startUtc.localeCompare(b.week.startUtc)), [data.archive]);
  switch (route.view) {
    case "discover":
    case "crate": {
      const weekId = route.view === "discover" ? data.currentWeekId : route.week!;
      const crate = data.crates[weekId];
      if (!crate) return <EmptyState title="Crate not found" body="There is no crate for that week in this demo." />;
      const i = sorted.findIndex((a) => a.week.id === weekId);
      const prev = sorted[i - 1]?.week.id ?? null;
      const nextEntry = sorted[i + 1];
      const isCurrent = weekId === data.currentWeekId;
      const next = isCurrent ? null : nextEntry ? (nextEntry.isCurrent ? "current" : nextEntry.week.id) : null;
      return <CrateWorkspace crate={crate} prevWeek={prev} nextWeek={next} isCurrent={isCurrent} simulatedExport={data.simulation.musicService ? (data.candidates[weekId] ?? []) : null} />;
    }
    case "archive":
      return <ArchiveList archive={data.archive} />;
    case "release": {
      const r = data.releases[route.releaseId!];
      return r ? <ReleasePage release={r} /> : <EmptyState title="Release not found" body="That release isn't in this demo." />;
    }
    case "turntable":
      return <TurntablePage />;
    case "collection":
      return <CollectionView />;
    case "settings":
      return <SettingsScreen integrations={data.integrations} notice={null} simulation={data.simulation} scopes={data.scopes} standalone />;
    case "account":
      return <SimAccountView />;
    case "admin":
      return <AdminScreens tab={route.tab} week={route.week} sim={data.simulation.admin} demoBanner data={data.admin} ingest={{ run: runIngestionInBrowser, where: "browser" }} />;
    case "demo":
      return <DemoGuidePage sim={data.simulation} standalone />;
    default:
      return <EmptyState title="Page not found" body="That page doesn't exist in this demo." />;
  }
}

class Boundary extends Component<{ children: ReactNode; resetKey: string }, { error: string | null }> {
  state = { error: null as string | null };
  static getDerivedStateFromError(e: unknown) {
    return { error: e instanceof Error ? e.message : "Something went wrong." };
  }
  componentDidUpdate(prev: { resetKey: string }) {
    if (prev.resetKey !== this.props.resetKey && this.state.error) this.setState({ error: null });
  }
  render() {
    if (this.state.error) return <EmptyState title="This view failed to load" body="Try another page, or reload the demo." />;
    return this.props.children;
  }
}

function App({ data }: { data: StandaloneData }) {
  const hash = useHash();
  const route = parseHash(hash);
  const hydrate = useCollection((s) => s.hydrate);
  useEffect(() => {
    void hydrate();
  }, [hydrate]);
  useEffect(() => {
    document.title = `${TITLES[route.view]} · CR4TES demo`;
    const f = pendingFragment;
    setPendingFragment(null);
    // Wait a frame so the new view is in the DOM before scrolling.
    requestAnimationFrame(() => {
      const el = f ? document.getElementById(f) : null;
      if (el) el.scrollIntoView({ block: "start" });
      else window.scrollTo(0, 0);
    });
  }, [hash, route.view]);

  return (
    <>
      <a
        href="#main"
        className="skip-link"
        onClick={(e) => {
          e.preventDefault();
          document.getElementById("main")?.focus();
        }}
      >
        Skip to content
      </a>
      <SimulationBridge enabled={data.simulation.enabled} account={data.simulation.account} />
      <AppHeader mode="demo" />
      <OfflineIndicator />
      <main id="main" tabIndex={-1} className="mx-auto w-full max-w-[1440px] px-4 pb-28 pt-4 outline-none md:px-6 md:pb-12">
        <Boundary resetKey={hash}>
          <View key={hash} route={route} data={data} />
        </Boundary>
      </main>
      <MiniPlayer />
      <MobileNav />
    </>
  );
}

async function boot() {
  const status = document.getElementById("boot-status");
  try {
    const res = await fetch("data.json");
    if (!res.ok || !res.body) throw new Error("data unavailable");
    // Show real progress: bytes received.
    const reader = res.body.getReader();
    const chunks: Uint8Array[] = [];
    let got = 0;
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      chunks.push(value);
      got += value.length;
      if (status) status.textContent = `Loading the catalogue… ${Math.round(got / 1024)} KB`;
    }
    const data = JSON.parse(new TextDecoder().decode(await new Blob(chunks as BlobPart[]).arrayBuffer())) as StandaloneData;
    document.getElementById("boot")?.remove();
    createRoot(document.getElementById("root")!).render(
      <StrictMode>
        <App data={data} />
      </StrictMode>,
    );
  } catch {
    if (status) status.textContent = "The demo couldn't load its catalogue. Reload the page to try again.";
  }
}

void boot();
