import * as fs from "node:fs";
import * as path from "node:path";
import {
  DEFAULT_ANDROID_APK_FILENAME,
  DEFAULT_ANDROID_META_FILENAME,
  DEFAULT_ANDROID_RELEASE_REPO,
  DEFAULT_ANDROID_RELEASE_TAG,
  formatApkFileSize,
  type AndroidReleaseInfo,
} from "@/lib/mobile/android-release-shared";

export {
  DEFAULT_ANDROID_APK_FILENAME,
  DEFAULT_ANDROID_META_FILENAME,
  DEFAULT_ANDROID_RELEASE_REPO,
  DEFAULT_ANDROID_RELEASE_TAG,
  formatApkFileSize,
  type AndroidReleaseInfo,
};

interface GitHubReleaseAsset {
  name?: string;
  size?: number;
  updated_at?: string;
  browser_download_url?: string;
}

interface GitHubReleasePayload {
  tag_name?: string;
  name?: string;
  html_url?: string;
  published_at?: string;
  body?: string | null;
  assets?: GitHubReleaseAsset[];
}

interface ReleaseMetadataJson {
  versionName?: string;
  versionCode?: number;
  sizeBytes?: number;
  sha256?: string;
  updatedAt?: string;
  commitSha?: string;
}

function extractSha256FromReleaseBody(body: string | null | undefined): string | null {
  if (!body) return null;
  const match = body.match(/sha-?256[:\s`]+([a-f0-9]{64})/i);
  return match?.[1]?.toLowerCase() ?? null;
}

function extractVersionFromReleaseText(
  ...candidates: Array<string | null | undefined>
): string | null {
  for (const candidate of candidates) {
    if (!candidate) continue;
    const match = candidate.match(/\bv?(\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?)\b/);
    if (match?.[1]) return match[1];
  }
  return null;
}

export function parseGitHubReleaseToAndroidInfo(
  payload: GitHubReleasePayload,
  fallbackReleaseUrl: string,
  metadata?: ReleaseMetadataJson | null
): AndroidReleaseInfo {
  const assets = Array.isArray(payload.assets) ? payload.assets : [];
  const apkAsset =
    assets.find(
      (a) =>
        typeof a.name === "string" &&
        a.name.toLowerCase() === DEFAULT_ANDROID_APK_FILENAME
    ) ??
    assets.find(
      (a) =>
        typeof a.name === "string" && a.name.toLowerCase().endsWith(".apk")
    );

  const releaseUrl = payload.html_url || fallbackReleaseUrl;
  const apkUrl =
    apkAsset?.browser_download_url &&
    apkAsset.browser_download_url.startsWith("https://")
      ? apkAsset.browser_download_url
      : null;

  const versionName =
    metadata?.versionName ||
    extractVersionFromReleaseText(payload.name, payload.body, apkAsset?.name) ||
    "1.0.0";

  const versionCode =
    typeof metadata?.versionCode === "number" &&
    Number.isFinite(metadata.versionCode)
      ? metadata.versionCode
      : null;

  const sizeBytes =
    typeof metadata?.sizeBytes === "number" && metadata.sizeBytes > 0
      ? metadata.sizeBytes
      : typeof apkAsset?.size === "number" && apkAsset.size > 0
        ? apkAsset.size
        : null;

  const sha256 =
    metadata?.sha256?.toLowerCase() ||
    extractSha256FromReleaseBody(payload.body);

  const updatedAt =
    metadata?.updatedAt || apkAsset?.updated_at || payload.published_at || null;

  const commitSha = metadata?.commitSha ?? null;

  return {
    available: Boolean(apkUrl),
    versionName,
    versionCode,
    sizeBytes,
    sha256,
    updatedAt,
    commitSha,
    apkUrl,
    releaseUrl,
    source: apkUrl ? "github-release" : "pending",
  };
}

function readLocalPublicFallback(releaseUrl: string): AndroidReleaseInfo | null {
  try {
    const downloadsDir = path.join(process.cwd(), "public", "downloads");
    const apkPath = path.join(downloadsDir, DEFAULT_ANDROID_APK_FILENAME);
    if (!fs.existsSync(apkPath)) return null;

    const stat = fs.statSync(apkPath);
    let meta: ReleaseMetadataJson | null = null;
    const metaPath = path.join(downloadsDir, DEFAULT_ANDROID_META_FILENAME);
    if (fs.existsSync(metaPath)) {
      try {
        meta = JSON.parse(fs.readFileSync(metaPath, "utf8")) as ReleaseMetadataJson;
      } catch {
        meta = null;
      }
    }

    return {
      available: true,
      versionName: meta?.versionName || "1.0.0",
      versionCode: typeof meta?.versionCode === "number" ? meta.versionCode : null,
      sizeBytes: meta?.sizeBytes ?? stat.size,
      sha256: meta?.sha256 ?? null,
      updatedAt: meta?.updatedAt ?? stat.mtime.toISOString(),
      commitSha: meta?.commitSha ?? null,
      apkUrl: `/downloads/${DEFAULT_ANDROID_APK_FILENAME}`,
      releaseUrl,
      source: "local-public",
    };
  } catch {
    return null;
  }
}

/**
 * Resolves the latest signed Folion Android APK metadata without touching
 * Supabase or adding any database egress.
 *
 * Resolution order:
 * 1. Explicit `ANDROID_APK_DOWNLOAD_URL` env override (HTTPS only).
 * 2. Rolling GitHub Release (`android-latest`) published automatically on every
 *    push to `main` by `.github/workflows/android-release.yml` (cached 60s).
 * 3. Optional self-hosted `public/downloads/folion-android-latest.apk`.
 * 4. Honest `pending` fallback linking to the repository releases page.
 */
export async function resolveLatestAndroidRelease(): Promise<AndroidReleaseInfo> {
  const repo =
    process.env.ANDROID_RELEASE_GITHUB_REPO?.trim() ||
    DEFAULT_ANDROID_RELEASE_REPO;
  const tag =
    process.env.ANDROID_RELEASE_GITHUB_TAG?.trim() ||
    DEFAULT_ANDROID_RELEASE_TAG;
  const fallbackReleaseUrl = `https://github.com/${repo}/releases/tag/${encodeURIComponent(
    tag
  )}`;

  const envUrl = process.env.ANDROID_APK_DOWNLOAD_URL?.trim();
  if (envUrl && envUrl.startsWith("https://")) {
    const rawSize = Number(process.env.ANDROID_APK_SIZE_BYTES);
    const rawCode = Number(process.env.ANDROID_APK_VERSION_CODE);
    return {
      available: true,
      versionName: process.env.ANDROID_APK_VERSION_NAME?.trim() || "1.0.0",
      versionCode: Number.isFinite(rawCode) && rawCode > 0 ? rawCode : null,
      sizeBytes: Number.isFinite(rawSize) && rawSize > 0 ? rawSize : null,
      sha256: process.env.ANDROID_APK_SHA256?.trim().toLowerCase() || null,
      updatedAt: process.env.ANDROID_APK_UPDATED_AT?.trim() || null,
      commitSha: null,
      apkUrl: envUrl,
      releaseUrl: fallbackReleaseUrl,
      source: "env",
    };
  }

  // Fetch rolling GitHub release metadata with a strict timeout so SSR never stalls
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 3500);
  try {
    const headers: Record<string, string> = {
      Accept: "application/vnd.github+json",
      "User-Agent": "folionz-release-resolver/1.0",
    };
    const token = process.env.GITHUB_RELEASE_READ_TOKEN?.trim();
    if (token) {
      headers.Authorization = `Bearer ${token}`;
    }

    const res = await fetch(
      `https://api.github.com/repos/${repo}/releases/tags/${encodeURIComponent(
        tag
      )}`,
      {
        headers,
        signal: controller.signal,
        next: { revalidate: 60 },
      }
    );

    if (res.ok) {
      const payload = (await res.json()) as GitHubReleasePayload;
      let metadata: ReleaseMetadataJson | null = null;
      const metaAsset = payload.assets?.find(
        (a) =>
          typeof a.name === "string" &&
          a.name.toLowerCase() === DEFAULT_ANDROID_META_FILENAME &&
          typeof a.browser_download_url === "string" &&
          a.browser_download_url.startsWith("https://")
      );
      if (metaAsset?.browser_download_url) {
        try {
          const metaRes = await fetch(metaAsset.browser_download_url, {
            signal: controller.signal,
            next: { revalidate: 60 },
          });
          if (metaRes.ok) {
            metadata = (await metaRes.json()) as ReleaseMetadataJson;
          }
        } catch {
          metadata = null;
        }
      }

      const resolved = parseGitHubReleaseToAndroidInfo(
        payload,
        fallbackReleaseUrl,
        metadata
      );
      if (resolved.available) {
        return resolved;
      }
    }
  } catch {
    // Fall through cleanly to local fallback or pending status
  } finally {
    clearTimeout(timeout);
  }

  const localFallback = readLocalPublicFallback(fallbackReleaseUrl);
  if (localFallback) {
    return localFallback;
  }

  return {
    available: false,
    versionName: "1.0.0",
    versionCode: null,
    sizeBytes: null,
    sha256: null,
    updatedAt: null,
    commitSha: null,
    apkUrl: null,
    releaseUrl: fallbackReleaseUrl,
    source: "pending",
  };
}
