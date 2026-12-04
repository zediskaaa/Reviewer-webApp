import bundledRelease from "@/lib/mobile/bundled-android-release.json";

export interface AndroidReleaseInfo {
  available: boolean;
  versionName: string;
  versionCode: number | null;
  sizeBytes: number | null;
  sha256: string | null;
  updatedAt: string | null;
  commitSha: string | null;
  apkUrl: string | null;
  releaseUrl: string;
  source: "env" | "github-release" | "local-public" | "pending";
}

export const DEFAULT_ANDROID_RELEASE_REPO = "zediskaaa/Reviewer-webApp";
export const DEFAULT_ANDROID_RELEASE_TAG = "android-latest";
export const DEFAULT_ANDROID_APK_FILENAME = "folion-android-latest.apk";
export const DEFAULT_ANDROID_META_FILENAME = "android-release.json";

export const BUNDLED_ANDROID_RELEASE: AndroidReleaseInfo = {
  available: true,
  versionName: bundledRelease.versionName,
  versionCode: bundledRelease.versionCode,
  sizeBytes: bundledRelease.sizeBytes,
  sha256: bundledRelease.sha256,
  updatedAt: bundledRelease.updatedAt,
  commitSha: bundledRelease.commitSha,
  apkUrl: `/downloads/${bundledRelease.fileName}`,
  releaseUrl: `https://github.com/${DEFAULT_ANDROID_RELEASE_REPO}/releases/tag/${DEFAULT_ANDROID_RELEASE_TAG}`,
  source: "local-public",
};

export const FALLBACK_ANDROID_RELEASE: AndroidReleaseInfo =
  BUNDLED_ANDROID_RELEASE;

export function formatApkFileSize(
  bytes: number | null | undefined
): string | null {
  if (!bytes || !Number.isFinite(bytes) || bytes <= 0) return null;
  const mb = bytes / (1024 * 1024);
  if (mb >= 1) {
    return `${mb.toFixed(1)} MB`;
  }
  const kb = Math.max(1, Math.round(bytes / 1024));
  return `${kb} KB`;
}
