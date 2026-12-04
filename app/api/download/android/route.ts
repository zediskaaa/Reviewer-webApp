import { NextResponse, type NextRequest } from "next/server";
import { resolveLatestAndroidRelease } from "@/lib/mobile/android-release";

export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  const release = await resolveLatestAndroidRelease();
  const wantsMeta =
    request.nextUrl.searchParams.get("meta") === "1" ||
    request.headers.get("accept")?.includes("application/json");

  if (wantsMeta) {
    return NextResponse.json(
      {
        available: release.available,
        versionName: release.versionName,
        versionCode: release.versionCode,
        sizeBytes: release.sizeBytes,
        sha256: release.sha256,
        updatedAt: release.updatedAt,
        commitSha: release.commitSha,
        downloadUrl: release.available ? "/api/download/android" : null,
        releaseUrl: release.releaseUrl,
        source: release.source,
      },
      {
        status: 200,
        headers: {
          "Cache-Control": "public, s-maxage=60, stale-while-revalidate=300",
        },
      }
    );
  }

  if (!release.available || !release.apkUrl) {
    return NextResponse.json(
      {
        error:
          "The latest signed Folion Android APK has not been published to GitHub Releases yet.",
        releaseUrl: release.releaseUrl,
      },
      {
        status: 404,
        headers: {
          "Cache-Control": "no-store",
        },
      }
    );
  }

  const targetUrl = release.apkUrl.startsWith("https://")
    ? release.apkUrl
    : new URL(
        `${release.apkUrl}?v=${encodeURIComponent(release.versionName)}`,
        request.nextUrl.origin
      ).toString();

  return NextResponse.redirect(targetUrl, {
    status: 302,
    headers: {
      "Cache-Control": "no-store",
    },
  });
}
