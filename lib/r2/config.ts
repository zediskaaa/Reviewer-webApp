import type { MediaAssetKind } from "@/types/database";

export interface R2ServerConfig {
  accountId: string;
  accessKeyId: string;
  secretAccessKey: string;
  bucketName: string;
  endpoint: string;
}

export const R2_UPLOAD_URL_TTL_SECONDS = 300; // 5 minutes
export const R2_DOWNLOAD_URL_TTL_SECONDS = 300; // 5 minutes
export const R2_PENDING_RESERVATION_MINUTES = 10;

const UUID_PATTERN =
  "[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}";
const UUID_REGEX = new RegExp(`^${UUID_PATTERN}$`, "i");
const EXT_REGEX = /^[a-z0-9]{2,8}$/;

export function buildR2Endpoint(accountId: string): string {
  return `https://${accountId.trim()}.r2.cloudflarestorage.com`;
}

export function isR2Configured(): boolean {
  if (typeof window !== "undefined") return false;
  return Boolean(
    process.env.R2_ACCOUNT_ID?.trim() &&
      process.env.R2_ACCESS_KEY_ID?.trim() &&
      process.env.R2_SECRET_ACCESS_KEY?.trim() &&
      process.env.R2_BUCKET_NAME?.trim()
  );
}

export function getR2Config(): R2ServerConfig {
  if (typeof window !== "undefined") {
    throw new Error("Cloudflare R2 configuration is strictly server-only.");
  }

  const accountId = process.env.R2_ACCOUNT_ID?.trim() ?? "";
  const accessKeyId = process.env.R2_ACCESS_KEY_ID?.trim() ?? "";
  const secretAccessKey = process.env.R2_SECRET_ACCESS_KEY?.trim() ?? "";
  const bucketName = process.env.R2_BUCKET_NAME?.trim() ?? "";

  if (!accountId || !accessKeyId || !secretAccessKey || !bucketName) {
    throw new Error(
      "Cloudflare R2 is not configured. Set R2_ACCOUNT_ID, R2_ACCESS_KEY_ID, R2_SECRET_ACCESS_KEY, and R2_BUCKET_NAME on the server."
    );
  }

  return {
    accountId,
    accessKeyId,
    secretAccessKey,
    bucketName,
    endpoint: buildR2Endpoint(accountId),
  };
}

/**
 * Generates an immutable, user-scoped R2 object key:
 * - Images: `users/{user_id}/images/{asset_id}.{ext}`
 * - Future documents/audio: `users/{user_id}/attachments/{asset_id}.{ext}`
 */
export function buildR2ObjectKey(params: {
  userId: string;
  assetId: string;
  kind?: MediaAssetKind;
  extension: string;
}): string {
  const { userId, assetId, kind = "image" } = params;
  const ext = params.extension.trim().toLowerCase().replace(/^\./, "");

  if (!UUID_REGEX.test(userId)) {
    throw new Error("Invalid user ID for R2 object key.");
  }
  if (!UUID_REGEX.test(assetId)) {
    throw new Error("Invalid asset ID for R2 object key.");
  }
  if (!EXT_REGEX.test(ext)) {
    throw new Error("Invalid file extension for R2 object key.");
  }

  const folder = kind === "image" ? "images" : "attachments";
  return `users/${userId}/${folder}/${assetId}.${ext}`;
}

/**
 * Independently verifies that an R2 object key belongs strictly to `userId`
 * and contains no path traversal or unexpected prefixes.
 */
export function isOwnedR2ObjectKey(userId: string, objectKey: string): boolean {
  if (!UUID_REGEX.test(userId)) return false;
  if (!objectKey || objectKey.includes("..") || objectKey.includes("\\")) {
    return false;
  }
  const regex = new RegExp(
    `^users/${userId}/(images|attachments)/${UUID_PATTERN}\\.[a-z0-9]{2,8}$`,
    "i"
  );
  return regex.test(objectKey);
}
