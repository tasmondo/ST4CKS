import { notFound } from "next/navigation";
import { getMode, getSimulation } from "@/lib/config/env";
import { DemoGuidePage } from "@/components/simulation/DemoGuidePage";

export const dynamic = "force-dynamic";
export const metadata = { title: "Demo guide" };

export default function DemoPage() {
  if (getMode() !== "demo") notFound();
  return <DemoGuidePage sim={getSimulation()} />;
}
