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

export const FALLBACK_ANDROID_RELEASE: AndroidReleaseInfo = {
  available: false,
  versionName: "1.0.0",
  versionCode: null,
  sizeBytes: null,
  sha256: null,
  updatedAt: null,
  commitSha: null,
  apkUrl: null,
  releaseUrl: `https://github.com/${DEFAULT_ANDROID_RELEASE_REPO}/releases/tag/${DEFAULT_ANDROID_RELEASE_TAG}`,
  source: "pending",
};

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
