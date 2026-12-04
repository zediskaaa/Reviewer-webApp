import {
  BUNDLED_ANDROID_RELEASE,
  DEFAULT_ANDROID_APK_FILENAME,
  DEFAULT_ANDROID_META_FILENAME,
  DEFAULT_ANDROID_RELEASE_REPO,
  DEFAULT_ANDROID_RELEASE_TAG,
  formatApkFileSize,
  type AndroidReleaseInfo,
} from "@/lib/mobile/android-release-shared";

export {
  BUNDLED_ANDROID_RELEASE,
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

export function isNewerAndroidRelease(
  candidate: AndroidReleaseInfo,
  baseline: AndroidReleaseInfo
): boolean {
  if (!candidate.available || !candidate.apkUrl) return false;
  if (!baseline.available || !baseline.apkUrl) return true;

  if (
    candidate.versionCode !== null &&
    baseline.versionCode !== null &&
    candidate.versionCode !== baseline.versionCode
  ) {
    return candidate.versionCode > baseline.versionCode;
  }

  const candidateTs = candidate.updatedAt ? Date.parse(candidate.updatedAt) : 0;
  const baselineTs = baseline.updatedAt ? Date.parse(baseline.updatedAt) : 0;
  if (candidateTs > 0 && baselineTs > 0) {
    return candidateTs > baselineTs;
  }

  return candidate.versionName !== baseline.versionName;
}

/**
 * Resolves the latest signed Folion Android APK metadata without touching
 * Supabase or adding any database egress.
 *
 * Resolution order:
 * 1. Explicit `ANDROID_APK_DOWNLOAD_URL` env override (HTTPS only).
 * 2. Rolling GitHub Release (`android-latest`) published automatically on every
 *    push to `main` by `.github/workflows/android-release.yml` (cached 60s),
 *    selected whenever it is newer than the bundled signed APK.
 * 3. Bundled signed APK at `public/downloads/folion-android-latest.apk` so
 *    clicking "Download for Android" ALWAYS triggers an instant direct download.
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

  const bundled: AndroidReleaseInfo = {
    ...BUNDLED_ANDROID_RELEASE,
    releaseUrl: fallbackReleaseUrl,
  };

  const envUrl = process.env.ANDROID_APK_DOWNLOAD_URL?.trim();
  if (envUrl && envUrl.startsWith("https://")) {
    const rawSize = Number(process.env.ANDROID_APK_SIZE_BYTES);
    const rawCode = Number(process.env.ANDROID_APK_VERSION_CODE);
    return {
      available: true,
      versionName: process.env.ANDROID_APK_VERSION_NAME?.trim() || bundled.versionName,
      versionCode: Number.isFinite(rawCode) && rawCode > 0 ? rawCode : bundled.versionCode,
      sizeBytes: Number.isFinite(rawSize) && rawSize > 0 ? rawSize : bundled.sizeBytes,
      sha256: process.env.ANDROID_APK_SHA256?.trim().toLowerCase() || bundled.sha256,
      updatedAt: process.env.ANDROID_APK_UPDATED_AT?.trim() || bundled.updatedAt,
      commitSha: null,
      apkUrl: envUrl,
      releaseUrl: fallbackReleaseUrl,
      source: "env",
    };
  }

  // Check rolling GitHub Release with a strict 2.5s timeout so SSR never stalls
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 2500);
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
      if (isNewerAndroidRelease(resolved, bundled)) {
        return resolved;
      }
    }
  } catch {
    // Fall through cleanly to bundled signed APK
  } finally {
    clearTimeout(timeout);
  }

  return bundled;
}
