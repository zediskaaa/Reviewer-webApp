import "fake-indexeddb/auto";
import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  DEFAULT_GLOBAL_STORAGE_SOFT_LIMIT_BYTES,
  DEFAULT_MAX_STORED_IMAGE_BYTES,
  DEFAULT_USER_IMAGE_QUOTA_BYTES,
  HIGH_DETAIL_MAX_STORED_IMAGE_BYTES,
  IMAGE_CONTEXT_LIMITS,
  MAX_COMPRESSED_UPLOAD_BYTES,
  MAX_RAW_UPLOAD_BYTES,
  formatBytes,
  getUserImageQuotaBytes,
} from "@/lib/images/config";
import {
  buildR2Endpoint,
  buildR2ObjectKey,
  isOwnedR2ObjectKey,
} from "@/lib/r2/config";
import {
  checkAssetEndpointRateLimit,
  resetAssetRateLimitsForTests,
} from "@/lib/r2/rate-limit";
import {
  IMAGE_CACHE_TTL_MS,
  clearAllImageCache,
  getCachedImageBlob,
  setCachedImageBlob,
} from "@/lib/cache/image-cache";

const USER_A = "11111111-1111-4111-8111-111111111111";
const USER_B = "22222222-2222-4222-8222-222222222222";
const ASSET_1 = "33333333-3333-4333-8333-333333333333";

describe("Cloudflare R2 object keys and ownership invariants", () => {
  it("generates immutable user-scoped image and attachment object keys", () => {
    const imgKey = buildR2ObjectKey({
      userId: USER_A,
      assetId: ASSET_1,
      kind: "image",
      extension: "webp",
    });
    expect(imgKey).toBe(`users/${USER_A}/images/${ASSET_1}.webp`);

    const docKey = buildR2ObjectKey({
      userId: USER_A,
      assetId: ASSET_1,
      kind: "document",
      extension: ".PDF",
    });
    expect(docKey).toBe(`users/${USER_A}/attachments/${ASSET_1}.pdf`);
  });

  it("rejects malformed UUIDs or unsafe file extensions", () => {
    expect(() =>
      buildR2ObjectKey({
        userId: "../other-user",
        assetId: ASSET_1,
        extension: "webp",
      })
    ).toThrow();

    expect(() =>
      buildR2ObjectKey({
        userId: USER_A,
        assetId: "not-a-uuid",
        extension: "webp",
      })
    ).toThrow();

    expect(() =>
      buildR2ObjectKey({
        userId: USER_A,
        assetId: ASSET_1,
        extension: "webp/../../evil",
      })
    ).toThrow();
  });

  it("validates ownership strictly and blocks cross-user or traversal keys", () => {
    const validImgKey = `users/${USER_A}/images/${ASSET_1}.webp`;
    const validAttKey = `users/${USER_A}/attachments/${ASSET_1}.pdf`;

    expect(isOwnedR2ObjectKey(USER_A, validImgKey)).toBe(true);
    expect(isOwnedR2ObjectKey(USER_A, validAttKey)).toBe(true);

    // Cross-user access must fail
    expect(isOwnedR2ObjectKey(USER_B, validImgKey)).toBe(false);
    // Traversal, backslashes, nested paths, or arbitrary filenames must fail
    expect(
      isOwnedR2ObjectKey(USER_A, `users/${USER_A}/images/../${USER_B}/${ASSET_1}.webp`)
    ).toBe(false);
    expect(
      isOwnedR2ObjectKey(USER_A, `users/${USER_A}/images/custom-name.webp`)
    ).toBe(false);
    expect(
      isOwnedR2ObjectKey(USER_A, `users/${USER_A}/public/${ASSET_1}.webp`)
    ).toBe(false);
    expect(
      isOwnedR2ObjectKey(USER_A, `users\\${USER_A}\\images\\${ASSET_1}.webp`)
    ).toBe(false);
  });

  it("builds the standard Cloudflare R2 S3-compatible endpoint", () => {
    expect(buildR2Endpoint("  abc123def456  ")).toBe(
      "https://abc123def456.r2.cloudflarestorage.com"
    );
  });
});

describe("R2 storage quotas and per-context image limits", () => {
  it("matches the configured R2 limits and quota defaults", () => {
    expect(IMAGE_CONTEXT_LIMITS.reviewer).toBe(100);
    expect(IMAGE_CONTEXT_LIMITS.flashcard_front).toBe(3);
    expect(IMAGE_CONTEXT_LIMITS.flashcard_back).toBe(3);
    expect(IMAGE_CONTEXT_LIMITS.quiz_question).toBe(3);
    expect(IMAGE_CONTEXT_LIMITS.explanation).toBe(3);

    expect(DEFAULT_USER_IMAGE_QUOTA_BYTES).toBe(250 * 1024 * 1024);
    expect(MAX_RAW_UPLOAD_BYTES).toBe(10 * 1024 * 1024);
    expect(MAX_RAW_UPLOAD_BYTES).toBeLessThan(DEFAULT_USER_IMAGE_QUOTA_BYTES);
    expect(DEFAULT_GLOBAL_STORAGE_SOFT_LIMIT_BYTES).toBe(8 * 1024 * 1024 * 1024);
    expect(DEFAULT_MAX_STORED_IMAGE_BYTES).toBe(1 * 1024 * 1024);
    expect(HIGH_DETAIL_MAX_STORED_IMAGE_BYTES).toBe(2 * 1024 * 1024);
    expect(HIGH_DETAIL_MAX_STORED_IMAGE_BYTES).toBeGreaterThan(
      DEFAULT_MAX_STORED_IMAGE_BYTES
    );
    expect(HIGH_DETAIL_MAX_STORED_IMAGE_BYTES).toBeLessThanOrEqual(
      MAX_COMPRESSED_UPLOAD_BYTES
    );
    expect(formatBytes(8 * 1024 * 1024 * 1024)).toBe("8.00 GB");
  });

  it("uses the larger account quota by default while honoring environment overrides", () => {
    try {
      vi.stubEnv("NEXT_PUBLIC_USER_IMAGE_QUOTA_BYTES", undefined);
      vi.stubEnv("USER_IMAGE_QUOTA_BYTES", undefined);
      expect(getUserImageQuotaBytes()).toBe(250 * 1024 * 1024);
      vi.stubEnv("NEXT_PUBLIC_USER_IMAGE_QUOTA_BYTES", String(20 * 1024 * 1024));
      expect(getUserImageQuotaBytes()).toBe(250 * 1024 * 1024);
      vi.stubEnv("NEXT_PUBLIC_USER_IMAGE_QUOTA_BYTES", undefined);
      vi.stubEnv("USER_IMAGE_QUOTA_BYTES", String(20 * 1024 * 1024));
      expect(getUserImageQuotaBytes()).toBe(250 * 1024 * 1024);
      vi.stubEnv("USER_IMAGE_QUOTA_BYTES", undefined);
      vi.stubEnv("USER_IMAGE_QUOTA_BYTES", String(500 * 1024 * 1024));
      expect(getUserImageQuotaBytes()).toBe(500 * 1024 * 1024);
      vi.stubEnv("NEXT_PUBLIC_USER_IMAGE_QUOTA_BYTES", String(250 * 1024 * 1024));
      expect(getUserImageQuotaBytes()).toBe(250 * 1024 * 1024);
    } finally {
      vi.unstubAllEnvs();
    }
  });
});

describe("per-user R2 endpoint rate limiter", () => {
  beforeEach(() => {
    resetAssetRateLimitsForTests();
  });

  it("allows requests within the window, blocks excess, and isolates users & scopes", () => {
    const start = 1_700_000_000_000;

    expect(
      checkAssetEndpointRateLimit({
        scope: "upload_url",
        userId: USER_A,
        maxRequests: 2,
        windowMs: 60_000,
        now: start,
      }).allowed
    ).toBe(true);

    expect(
      checkAssetEndpointRateLimit({
        scope: "upload_url",
        userId: USER_A,
        maxRequests: 2,
        windowMs: 60_000,
        now: start + 1_000,
      }).allowed
    ).toBe(true);

    const blocked = checkAssetEndpointRateLimit({
      scope: "upload_url",
      userId: USER_A,
      maxRequests: 2,
      windowMs: 60_000,
      now: start + 2_000,
    });
    expect(blocked.allowed).toBe(false);
    expect(blocked.retryAfterSeconds).toBeGreaterThanOrEqual(58);

    // Different user is unaffected
    expect(
      checkAssetEndpointRateLimit({
        scope: "upload_url",
        userId: USER_B,
        maxRequests: 2,
        windowMs: 60_000,
        now: start + 2_000,
      }).allowed
    ).toBe(true);

    // Different scope for same user is unaffected
    expect(
      checkAssetEndpointRateLimit({
        scope: "download_url",
        userId: USER_A,
        maxRequests: 2,
        windowMs: 60_000,
        now: start + 2_000,
      }).allowed
    ).toBe(true);

    // Window expiry restores quota cleanly
    expect(
      checkAssetEndpointRateLimit({
        scope: "upload_url",
        userId: USER_A,
        maxRequests: 2,
        windowMs: 60_000,
        now: start + 61_000,
      }).allowed
    ).toBe(true);
  });
});

describe("IndexedDB private image cache isolation and TTL expiration", () => {
  beforeEach(async () => {
    await clearAllImageCache();
  });

  it("caches blobs per stable assetId, wipes on user switch, and evicts expired entries", async () => {
    const baseTime = 1_700_000_000_000;
    const blob = new Blob([new Uint8Array([1, 2, 3, 4])], { type: "image/webp" });

    await setCachedImageBlob(
      USER_A,
      {
        imageId: ASSET_1,
        mimeType: "image/webp",
        byteSize: 4,
        width: 400,
        height: 300,
        blob,
      },
      baseTime
    );

    // Valid before TTL
    const hit = await getCachedImageBlob(USER_A, ASSET_1, baseTime + 1000);
    expect(hit).not.toBeNull();
    expect(hit?.imageId).toBe(ASSET_1);

    // Cross-user read returns null
    const crossUser = await getCachedImageBlob(USER_B, ASSET_1, baseTime + 1000);
    expect(crossUser).toBeNull();

    // Expired after 7-day TTL is automatically evicted
    const expired = await getCachedImageBlob(
      USER_A,
      ASSET_1,
      baseTime + IMAGE_CACHE_TTL_MS + 1000
    );
    expect(expired).toBeNull();

    // Re-cache for USER_A, then writing for USER_B wipes USER_A's cache
    await setCachedImageBlob(
      USER_A,
      {
        imageId: ASSET_1,
        mimeType: "image/webp",
        byteSize: 4,
        width: 400,
        height: 300,
        blob,
      },
      baseTime
    );
    await setCachedImageBlob(
      USER_B,
      {
        imageId: "44444444-4444-4444-8444-444444444444",
        mimeType: "image/webp",
        byteSize: 4,
        width: 400,
        height: 300,
        blob,
      },
      baseTime
    );

    const afterSwitch = await getCachedImageBlob(
      USER_A,
      ASSET_1,
      baseTime + 2000
    );
    expect(afterSwitch).toBeNull();
  });
});
