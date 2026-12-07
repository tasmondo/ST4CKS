import { notFound, redirect } from "next/navigation";
import { getMode } from "@/lib/config/env";

export const dynamic = "force-dynamic";

/** The demo guide lives in Settings now. */
export default function DemoPage() {
  if (getMode() !== "demo") notFound();
  redirect("/settings#demo");
}
