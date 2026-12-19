import { NextResponse } from "next/server";
import { currentBuildId } from "@/lib/pwa/app-version";

// Built once per deployment, so each deployment answers with its own id.
export const dynamic = "force-static";

export function GET() {
  return NextResponse.json(
    { buildId: currentBuildId() },
    { headers: { "Cache-Control": "no-cache" } }
  );
}
