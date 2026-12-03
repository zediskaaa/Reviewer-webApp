import {
  DeleteObjectCommand,
  DeleteObjectsCommand,
  GetObjectCommand,
  HeadObjectCommand,
  ListObjectsV2Command,
  PutObjectCommand,
  S3Client,
} from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";
import {
  R2_DOWNLOAD_URL_TTL_SECONDS,
  R2_UPLOAD_URL_TTL_SECONDS,
  getR2Config,
  isR2Configured,
} from "@/lib/r2/config";
import {
  detectImageMimeFromMagicBytes,
  type AllowedImageMimeType,
} from "@/lib/images/config";

let cachedClient: S3Client | null = null;
let cachedSignature = "";

function assertServerOnly() {
  if (typeof window !== "undefined") {
    throw new Error("Cloudflare R2 client must only execute on the server.");
  }
}

export function getR2Client(): { client: S3Client; bucketName: string } {
  assertServerOnly();
  const cfg = getR2Config();
  const sig = `${cfg.accountId}:${cfg.accessKeyId}:${cfg.bucketName}`;

  if (!cachedClient || cachedSignature !== sig) {
    cachedClient = new S3Client({
      region: "auto",
      endpoint: cfg.endpoint,
      credentials: {
        accessKeyId: cfg.accessKeyId,
        secretAccessKey: cfg.secretAccessKey,
      },
      // Required for AWS SDK v3.729+ compatibility with Cloudflare R2 presigned PUT URLs
      requestChecksumCalculation: "WHEN_REQUIRED",
      responseChecksumValidation: "WHEN_REQUIRED",
    });
    cachedSignature = sig;
  }

  return { client: cachedClient, bucketName: cfg.bucketName };
}

export async function createPresignedR2PutUrl(params: {
  objectKey: string;
  contentType: string;
  contentLength: number;
  expiresInSeconds?: number;
}): Promise<{ uploadUrl: string; expiresAt: string }> {
  const { client, bucketName } = getR2Client();
  const ttl = Math.min(
    900,
    Math.max(60, params.expiresInSeconds ?? R2_UPLOAD_URL_TTL_SECONDS)
  );

  const command = new PutObjectCommand({
    Bucket: bucketName,
    Key: params.objectKey,
    ContentType: params.contentType,
    ContentLength: params.contentLength,
    CacheControl: "private, max-age=31536000, immutable",
  });

  const uploadUrl = await getSignedUrl(client, command, { expiresIn: ttl });
  const expiresAt = new Date(Date.now() + ttl * 1000).toISOString();

  return { uploadUrl, expiresAt };
}

export async function createPresignedR2GetUrl(params: {
  objectKey: string;
  expiresInSeconds?: number;
}): Promise<{ downloadUrl: string; expiresAt: string }> {
  const { client, bucketName } = getR2Client();
  const ttl = Math.min(
    900,
    Math.max(60, params.expiresInSeconds ?? R2_DOWNLOAD_URL_TTL_SECONDS)
  );

  const command = new GetObjectCommand({
    Bucket: bucketName,
    Key: params.objectKey,
    ResponseCacheControl: "private, max-age=300",
  });

  const downloadUrl = await getSignedUrl(client, command, { expiresIn: ttl });
  const expiresAt = new Date(Date.now() + ttl * 1000).toISOString();

  return { downloadUrl, expiresAt };
}

export interface VerifiedR2ImageObject {
  exists: boolean;
  actualSizeBytes: number;
  reportedContentType: string | null;
  detectedMimeType: AllowedImageMimeType | null;
}

/**
 * Independently verifies an uploaded object in Cloudflare R2 using HeadObject
 * plus a 16-byte range read to inspect binary magic bytes (never trusting client
 * Content-Type or size headers alone).
 */
export async function verifyUploadedR2ImageObject(
  objectKey: string
): Promise<VerifiedR2ImageObject> {
  const { client, bucketName } = getR2Client();

  let actualSizeBytes = 0;
  let reportedContentType: string | null = null;

  try {
    const head = await client.send(
      new HeadObjectCommand({
        Bucket: bucketName,
        Key: objectKey,
      })
    );
    actualSizeBytes = Number(head.ContentLength ?? 0);
    reportedContentType = head.ContentType ?? null;
  } catch (err) {
    const code = (err as { $metadata?: { httpStatusCode?: number }; name?: string })
      ?.$metadata?.httpStatusCode;
    const name = (err as { name?: string })?.name;
    if (code === 404 || name === "NotFound" || name === "NoSuchKey") {
      return {
        exists: false,
        actualSizeBytes: 0,
        reportedContentType: null,
        detectedMimeType: null,
      };
    }
    throw err;
  }

  if (actualSizeBytes <= 0) {
    return {
      exists: true,
      actualSizeBytes: 0,
      reportedContentType,
      detectedMimeType: null,
    };
  }

  // Read only the first 16 bytes from R2 to verify magic bytes without transferring the full object
  const rangeEnd = Math.min(15, actualSizeBytes - 1);
  const getRes = await client.send(
    new GetObjectCommand({
      Bucket: bucketName,
      Key: objectKey,
      Range: `bytes=0-${rangeEnd}`,
    })
  );

  let headerBytes: Uint8Array = new Uint8Array(0);
  if (getRes.Body) {
    headerBytes = await getRes.Body.transformToByteArray();
  }

  const detectedMimeType = detectImageMimeFromMagicBytes(headerBytes);

  return {
    exists: true,
    actualSizeBytes,
    reportedContentType,
    detectedMimeType,
  };
}

/** Idempotent single-object deletion from Cloudflare R2 */
export async function deleteR2Object(objectKey: string): Promise<void> {
  if (!isR2Configured() || !objectKey) return;
  const { client, bucketName } = getR2Client();
  try {
    await client.send(
      new DeleteObjectCommand({
        Bucket: bucketName,
        Key: objectKey,
      })
    );
  } catch (err) {
    const code = (err as { $metadata?: { httpStatusCode?: number }; name?: string })
      ?.$metadata?.httpStatusCode;
    const name = (err as { name?: string })?.name;
    if (code === 404 || name === "NotFound" || name === "NoSuchKey") {
      return;
    }
    throw err;
  }
}

/** Idempotent batch deletion from Cloudflare R2 in chunks of 1000 keys */
export async function deleteR2Objects(objectKeys: string[]): Promise<number> {
  if (!isR2Configured() || objectKeys.length === 0) return 0;
  const { client, bucketName } = getR2Client();
  const uniqueKeys = Array.from(new Set(objectKeys.filter(Boolean)));
  let deleted = 0;

  for (let i = 0; i < uniqueKeys.length; i += 1000) {
    const chunk = uniqueKeys.slice(i, i + 1000);
    await client.send(
      new DeleteObjectsCommand({
        Bucket: bucketName,
        Delete: {
          Objects: chunk.map((Key) => ({ Key })),
          Quiet: true,
        },
      })
    );
    deleted += chunk.length;
  }

  return deleted;
}

/**
 * Deletes every object under `users/{userId}/` in Cloudflare R2.
 * Used exclusively during administrator account deletion cleanup.
 */
export async function deleteAllUserR2Objects(userId: string): Promise<number> {
  if (!isR2Configured() || !userId) return 0;
  const { client, bucketName } = getR2Client();
  const prefix = `users/${userId}/`;

  let continuationToken: string | undefined;
  let totalDeleted = 0;

  for (let page = 0; page < 50; page += 1) {
    const listRes = await client.send(
      new ListObjectsV2Command({
        Bucket: bucketName,
        Prefix: prefix,
        MaxKeys: 1000,
        ContinuationToken: continuationToken,
      })
    );

    const keys = (listRes.Contents ?? [])
      .map((obj) => obj.Key)
      .filter((k): k is string => Boolean(k));

    if (keys.length > 0) {
      totalDeleted += await deleteR2Objects(keys);
    }

    if (!listRes.IsTruncated || !listRes.NextContinuationToken) {
      break;
    }
    continuationToken = listRes.NextContinuationToken;
  }

  return totalDeleted;
}
