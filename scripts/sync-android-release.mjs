/**
 * Copies the verified signed release APK into `public/downloads/folion-android-latest.apk`
 * and updates `lib/mobile/bundled-android-release.json` with its exact version, byte size,
 * SHA-256 checksum, and build timestamp so `/api/download/android` always triggers an
 * instant direct APK download even before a GitHub Release is published.
 *
 * Never copies or touches any keystore or signing credential files.
 */
import * as crypto from "node:crypto";
import * as fs from "node:fs";
import * as path from "node:path";
import { execSync } from "node:child_process";

const ROOT = process.cwd();
const APK_SOURCE = path.join(
  ROOT,
  "android",
  "app",
  "build",
  "outputs",
  "apk",
  "release",
  "app-release.apk"
);
const PUBLIC_DOWNLOADS_DIR = path.join(ROOT, "public", "downloads");
const APK_DEST = path.join(PUBLIC_DOWNLOADS_DIR, "folion-android-latest.apk");
const META_DEST = path.join(
  ROOT,
  "lib",
  "mobile",
  "bundled-android-release.json"
);

function resolveVersionInfo() {
  const envName = process.env.FOLION_VERSION_NAME?.trim();
  const envCode = Number(process.env.FOLION_VERSION_CODE);
  let versionName = envName || "1.0.0";
  let versionCode = Number.isFinite(envCode) && envCode > 0 ? envCode : 1;

  const outputMetaPath = path.join(
    ROOT,
    "android",
    "app",
    "build",
    "outputs",
    "apk",
    "release",
    "output-metadata.json"
  );
  if (fs.existsSync(outputMetaPath)) {
    try {
      const parsed = JSON.parse(fs.readFileSync(outputMetaPath, "utf8"));
      const first = parsed?.elements?.[0];
      if (!envName && typeof first?.versionName === "string" && first.versionName) {
        versionName = first.versionName;
      }
      if (
        !(Number.isFinite(envCode) && envCode > 0) &&
        typeof first?.versionCode === "number" &&
        first.versionCode > 0
      ) {
        versionCode = first.versionCode;
      }
    } catch {
      // Keep defaults
    }
  }

  return { versionName, versionCode };
}

function resolveCommitSha() {
  try {
    return execSync("git rev-parse --short HEAD", {
      cwd: ROOT,
      encoding: "utf8",
      stdio: ["ignore", "pipe", "ignore"],
    }).trim();
  } catch {
    return null;
  }
}

function main() {
  if (!fs.existsSync(APK_SOURCE)) {
    console.error(
      `Signed release APK not found at ${APK_SOURCE}. Run Gradle assembleRelease first.`
    );
    process.exit(1);
  }

  fs.mkdirSync(PUBLIC_DOWNLOADS_DIR, { recursive: true });
  fs.copyFileSync(APK_SOURCE, APK_DEST);

  const buffer = fs.readFileSync(APK_DEST);
  const sha256 = crypto.createHash("sha256").update(buffer).digest("hex");
  const { versionName, versionCode } = resolveVersionInfo();

  const metadata = {
    versionName,
    versionCode,
    sizeBytes: buffer.length,
    sha256,
    updatedAt: new Date().toISOString(),
    commitSha: resolveCommitSha(),
    fileName: "folion-android-latest.apk",
  };

  fs.writeFileSync(META_DEST, JSON.stringify(metadata, null, 2) + "\n", "utf8");
  console.log(
    `Synced signed APK (${metadata.sizeBytes} bytes, v${metadata.versionName}, SHA-256 ${metadata.sha256}) -> public/downloads/folion-android-latest.apk`
  );
}

main();
