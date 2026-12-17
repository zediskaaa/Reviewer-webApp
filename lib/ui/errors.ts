/**
 * Maps internal technical/database/network errors into concise, user-safe messages.
 * Never exposes raw SQL, PostgREST codes, stack traces, or tokens to end users.
 */
/** Shown when adding, editing or deleting is tried without a connection. */
export const OFFLINE_EDIT_MESSAGE =
  "You're offline. Adding, editing and deleting need an internet connection. You can still read and study.";

const SAFE_MESSAGE_PATTERNS: Array<{ test: RegExp; friendly: string }> = [
  {
    // Already user-facing; keep it instead of the generic connection message.
    test: /^You're offline. Adding, editing and deleting/,
    friendly: OFFLINE_EDIT_MESSAGE,
  },
  {
    test: /failed to fetch|networkerror|network request failed|load failed|err_internet_disconnected|offline/i,
    friendly: "Connection interrupted. Check your internet connection and try again.",
  },
  {
    test: /jwt|session|not authenticated|authentication required|invalid refresh token|token.*expired/i,
    friendly: "Your session has expired. Please sign in again to continue.",
  },
  {
    test: /suspended|banned/i,
    friendly: "Your account has been suspended. Contact an administrator for assistance.",
  },
  {
    test: /verify your email|email not confirmed/i,
    friendly: "Please verify your email address before continuing.",
  },
  {
    test: /administrator access|forbidden|permission denied|insufficient privilege/i,
    friendly: "You do not have permission to perform this action.",
  },
  {
    test: /row-level security|rls|violates.*policy/i,
    friendly: "You do not have permission to access or modify this item.",
  },
  {
    test: /duplicate key|unique constraint/i,
    friendly: "An item with these details already exists.",
  },
  {
    test: /foreign key constraint|violates foreign key/i,
    friendly: "The selected subject or topic is no longer available. Refresh and try again.",
  },
  {
    test: /pgrst116|json object requested, multiple \(or no\) rows|not found/i,
    friendly: "This record could not be found or may have been deleted.",
  },
  {
    test: /timeout|timed out|abort/i,
    friendly: "The request took too long to respond. Please try again.",
  },
  {
    test: /rate limit|too many requests/i,
    friendly: "Too many requests in a short time. Please wait a moment and try again.",
  },
];

const TECHNICAL_LEAK_REGEX =
  /(postgres|postgrest|supabase|pgrst\d+|sqlstate|relation "|column "|syntax error|stack|at \w+\s*\(|econnrefused|enotfound|fetch failed|http \d{3})/i;

export function getFriendlyErrorMessage(
  error: unknown,
  fallback = "Something went wrong. Please try again."
): string {
  const raw =
    typeof error === "string"
      ? error.trim()
      : error instanceof Error
        ? error.message.trim()
        : "";

  if (!raw) return fallback;

  for (const rule of SAFE_MESSAGE_PATTERNS) {
    if (rule.test.test(raw)) {
      return rule.friendly;
    }
  }

  // Block raw technical error strings from surfacing in the UI
  if (TECHNICAL_LEAK_REGEX.test(raw) || raw.length > 220) {
    return fallback;
  }

  return raw;
}
