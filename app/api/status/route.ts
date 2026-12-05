import { NextResponse } from "next/server";
import { getIntegrationStatus } from "@/lib/config/env";

export const dynamic = "force-dynamic";

/** Non-secret integration summary for the client. */
export function GET() {
  return NextResponse.json(getIntegrationStatus(), { headers: { "Cache-Control": "no-store" } });
}
