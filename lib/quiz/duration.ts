import type { ActiveQuizSession } from "@/types/quiz";

/**
 * Maximum foreground tick delta credited in a single active heartbeat.
 * Prevents OS sleep, laptop lid close, or mobile tab suspension from
 * injecting hours of away time into a quiz attempt.
 */
export const MAX_ACTIVE_TICK_MS = 2_000;

/**
 * Pause active elapsed accumulation after 3 minutes of zero user interaction
 * (leaves generous thinking time per question while preventing open-tab
 * walk-aways from inflating quiz duration).
 */
export const ACTIVE_IDLE_THRESHOLD_MS = 3 * 60 * 1_000;

export function resolveInitialElapsedSeconds(
  session: Pick<ActiveQuizSession, "elapsedSeconds" | "remainingSeconds" | "config">
): number {
  const limitSeconds =
    session.config.timeLimitMinutes !== null
      ? Math.max(1, Math.round(session.config.timeLimitMinutes * 60))
      : null;

  if (
    typeof session.elapsedSeconds === "number" &&
    Number.isFinite(session.elapsedSeconds)
  ) {
    const clamped = Math.max(0, Math.round(session.elapsedSeconds));
    return limitSeconds !== null ? Math.min(limitSeconds, clamped) : clamped;
  }

  if (limitSeconds !== null && session.remainingSeconds !== null) {
    return Math.max(
      0,
      Math.min(limitSeconds, Math.round(limitSeconds - session.remainingSeconds))
    );
  }

  // Legacy untimed sessions stored prior to active elapsed tracking start fresh
  // from 0 so stale resumed sessions never inherit hours of away time.
  return 0;
}

export function advanceActiveElapsedMs(params: {
  elapsedMs: number;
  lastTickAt: number;
  lastActivityAt: number;
  now: number;
  isVisible: boolean;
  maxTickMs?: number;
  idleThresholdMs?: number;
}): { elapsedMs: number; lastTickAt: number } {
  const maxTickMs = params.maxTickMs ?? MAX_ACTIVE_TICK_MS;
  const idleThresholdMs = params.idleThresholdMs ?? ACTIVE_IDLE_THRESHOLD_MS;
  const rawDelta = Math.max(0, params.now - params.lastTickAt);

  if (!params.isVisible || rawDelta === 0) {
    return {
      elapsedMs: params.elapsedMs,
      lastTickAt: params.now,
    };
  }

  const idleMs = Math.max(0, params.now - params.lastActivityAt);
  if (idleMs > idleThresholdMs) {
    return {
      elapsedMs: params.elapsedMs,
      lastTickAt: params.now,
    };
  }

  const creditedDelta = Math.min(rawDelta, maxTickMs);
  return {
    elapsedMs: params.elapsedMs + creditedDelta,
    lastTickAt: params.now,
  };
}

export function resolveCompletedDurationSeconds(
  session: Pick<
    ActiveQuizSession,
    "startedAt" | "elapsedSeconds" | "remainingSeconds" | "config"
  >,
  now: number = Date.now()
): number {
  const limitSeconds =
    session.config.timeLimitMinutes !== null
      ? Math.max(1, Math.round(session.config.timeLimitMinutes * 60))
      : null;

  if (
    typeof session.elapsedSeconds === "number" &&
    Number.isFinite(session.elapsedSeconds)
  ) {
    const active = Math.max(1, Math.round(session.elapsedSeconds));
    return limitSeconds !== null ? Math.min(limitSeconds, active) : active;
  }

  if (limitSeconds !== null && session.remainingSeconds !== null) {
    return Math.max(
      1,
      Math.min(limitSeconds, Math.round(limitSeconds - session.remainingSeconds))
    );
  }

  return Math.max(1, Math.round((now - session.startedAt) / 1000));
}
