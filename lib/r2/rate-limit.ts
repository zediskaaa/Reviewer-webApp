/**
 * Lightweight per-user in-memory sliding-window rate limiter protecting
 * Cloudflare R2 upload authorization and private signing endpoints.
 */

interface WindowState {
  timestamps: number[];
}

const buckets = new Map<string, WindowState>();
const MAX_BUCKETS = 2000;

export interface RateLimitDecision {
  allowed: boolean;
  retryAfterSeconds: number;
  remaining: number;
}

export function checkAssetEndpointRateLimit(params: {
  scope: "upload_url" | "download_url" | "finalize";
  userId: string;
  maxRequests: number;
  windowMs: number;
  now?: number;
}): RateLimitDecision {
  const { scope, userId, maxRequests, windowMs } = params;
  const now = params.now ?? Date.now();
  const key = `${scope}:${userId}`;

  if (buckets.size > MAX_BUCKETS) {
    // Evict stale entries to keep memory strictly bounded
    for (const [k, state] of buckets.entries()) {
      const latest = state.timestamps[state.timestamps.length - 1] ?? 0;
      if (now - latest > windowMs) {
        buckets.delete(k);
      }
    }
  }

  const entry = buckets.get(key) ?? { timestamps: [] };
  const cutoff = now - windowMs;
  const recent = entry.timestamps.filter((ts) => ts > cutoff);

  if (recent.length >= maxRequests) {
    const oldest = recent[0] ?? now;
    const retryAfterSeconds = Math.max(
      1,
      Math.ceil((oldest + windowMs - now) / 1000)
    );
    buckets.set(key, { timestamps: recent });
    return {
      allowed: false,
      retryAfterSeconds,
      remaining: 0,
    };
  }

  recent.push(now);
  buckets.set(key, { timestamps: recent });

  return {
    allowed: true,
    retryAfterSeconds: 0,
    remaining: Math.max(0, maxRequests - recent.length),
  };
}

export function resetAssetRateLimitsForTests(): void {
  buckets.clear();
}
