interface RateLimitRecord {
  timestamps: number[];
}

const buckets = new Map<string, RateLimitRecord>();
const MAX_BUCKETS = 2000;

function pruneBuckets(now: number, maxWindowMs: number): void {
  if (buckets.size <= MAX_BUCKETS) return;
  for (const [key, record] of buckets.entries()) {
    const latest = record.timestamps[record.timestamps.length - 1] ?? 0;
    if (now - latest > maxWindowMs) {
      buckets.delete(key);
    }
  }
}

/**
 * Lightweight in-memory sliding-window rate limiter to protect Brevo email
 * delivery endpoints from accidental bursts or abuse.
 */
export function checkEmailRateLimit(
  bucketKey: string,
  options: { maxAttempts: number; windowMs: number }
): { allowed: true; retryAfterSeconds: 0 } | { allowed: false; retryAfterSeconds: number } {
  const now = Date.now();
  const windowStart = now - options.windowMs;
  const existing = buckets.get(bucketKey);
  const recent = existing
    ? existing.timestamps.filter((ts) => ts > windowStart)
    : [];

  if (recent.length >= options.maxAttempts) {
    const oldestInWindow = recent[0] ?? now;
    const retryAfterMs = Math.max(1000, oldestInWindow + options.windowMs - now);
    buckets.set(bucketKey, { timestamps: recent });
    return {
      allowed: false,
      retryAfterSeconds: Math.ceil(retryAfterMs / 1000),
    };
  }

  recent.push(now);
  buckets.set(bucketKey, { timestamps: recent });
  pruneBuckets(now, Math.max(options.windowMs, 900_000));
  return { allowed: true, retryAfterSeconds: 0 };
}

export function resetEmailRateLimits(): void {
  buckets.clear();
}
