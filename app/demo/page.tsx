import { notFound } from "next/navigation";
import { getMode, getSimulation } from "@/lib/config/env";
import { DemoGuide } from "@/components/simulation/DemoGuide";

export const dynamic = "force-dynamic";
export const metadata = { title: "Demo guide" };

export default function DemoPage() {
  if (getMode() !== "demo") notFound();
  const sim = getSimulation();
  return (
    <div className="flex max-w-3xl flex-col gap-6">
      <div>
        <h1 className="text-3xl font-semibold tracking-tight">Demo guide</h1>
        <p className="mt-2 text-sm text-ink-muted">
          This deployment runs in demo mode. The crates are real output of the CR4TES discovery pipeline, run over fictional shops and posts, with original synthesised audio. Services that need accounts or credentials are simulated in your browser and marked <em>Simulated</em>. Nothing is sent to Spotify, Instagram, Supabase or any shop.
        </p>
      </div>
      <DemoGuide account={sim.account} musicService={sim.musicService} admin={sim.admin} />
    </div>
  );
}
