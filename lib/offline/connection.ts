/**
 * Decides when to stop waiting for the network and use the copy saved on this
 * device.
 *
 * Why a plain try/catch is not enough: once the login token has expired (about
 * an hour), the Supabase client keeps retrying the refresh for 30 seconds
 * before any read fails, and on Wi-Fi without internet a request may never
 * fail at all. Either way a downloaded reviewer looked like it would not open.
 */

/** With a saved copy on the device, waiting longer than this has no benefit. */
const WAIT_WITH_SAVED_COPY_MS = 5_000;
/** Part of what is needed is saved: give the rest a little longer. */
const WAIT_WITH_PARTIAL_COPY_MS = 12_000;
/** The user asked for the latest data, so be patient. */
const WAIT_WHEN_FORCED_MS = 15_000;
/** Nothing is saved, so a slow answer is still better than none. */
const WAIT_WITHOUT_COPY_MS = 30_000;
/** After a failed attempt, saved copies open at once for this long. */
const SKIP_AFTER_FAILURE_MS = 60_000;
/** Kept for the tab, so a page that loads in full does not wait all over again. */
const SKIP_STORAGE_KEY = "folionz-skip-network-until";

/** Matches the "Connection interrupted" message in lib/ui/errors.ts. */
const UNREACHABLE_MESSAGE = "Network request failed";
const NETWORK_ERROR = /failed to fetch|networkerror|network request failed|load failed|fetch failed/i;

let skipNetworkUntil = 0;

function setSkipNetworkUntil(value: number): void {
  if (value === skipNetworkUntil) return;
  skipNetworkUntil = value;
  try {
    if (value === 0) window.sessionStorage.removeItem(SKIP_STORAGE_KEY);
    else window.sessionStorage.setItem(SKIP_STORAGE_KEY, String(value));
  } catch {
    // Storage can be blocked; remembering it for this page is enough.
  }
}

if (typeof window !== "undefined") {
  try {
    const stored = Number(window.sessionStorage.getItem(SKIP_STORAGE_KEY)) || 0;
    // Ignore a value further ahead than possible, e.g. after a clock change.
    if (stored <= Date.now() + SKIP_AFTER_FAILURE_MS) skipNetworkUntil = stored;
  } catch {
    // Same as above.
  }
  window.addEventListener("online", () => setSkipNetworkUntil(0));
}

/** True when the device itself reports that it has no connection. */
export function isOffline(): boolean {
  return typeof navigator !== "undefined" && navigator.onLine === false;
}

/** True when a network attempt would only delay showing the saved copy. */
export function isNetworkUnreachable(): boolean {
  return isOffline() || Date.now() < skipNetworkUntil;
}

export interface FromNetworkOptions {
  /** How much of the requested data is already saved on this device. */
  saved: "all" | "some" | "none";
  /** The user asked for the latest data. */
  force?: boolean;
}

/**
 * Runs a read against the network, but gives up early enough that the caller
 * can fall back to its saved copy. Rejects at once while offline.
 */
export async function fromNetwork<T>(
  request: () => Promise<T>,
  { saved, force = false }: FromNetworkOptions
): Promise<T> {
  if (isOffline()) throw new Error(UNREACHABLE_MESSAGE);
  if (saved === "all" && !force && isNetworkUnreachable()) {
    throw new Error(UNREACHABLE_MESSAGE);
  }

  const waitMs = force
    ? WAIT_WHEN_FORCED_MS
    : saved === "all"
      ? WAIT_WITH_SAVED_COPY_MS
      : saved === "some"
        ? WAIT_WITH_PARTIAL_COPY_MS
        : WAIT_WITHOUT_COPY_MS;

  return new Promise<T>((resolve, reject) => {
    const giveUp = () => {
      clearTimeout(timer);
      globalThis.removeEventListener?.("offline", giveUp);
      setSkipNetworkUntil(Date.now() + SKIP_AFTER_FAILURE_MS);
      reject(new Error(UNREACHABLE_MESSAGE));
    };
    const timer = setTimeout(giveUp, waitMs);
    // The connection dropped while waiting: no need to sit out the timer.
    globalThis.addEventListener?.("offline", giveUp);

    request().then(
      (value) => {
        clearTimeout(timer);
        globalThis.removeEventListener?.("offline", giveUp);
        // Also when it arrives late: the network works again.
        setSkipNetworkUntil(0);
        resolve(value);
      },
      (error: unknown) => {
        clearTimeout(timer);
        globalThis.removeEventListener?.("offline", giveUp);
        if (error instanceof Error && NETWORK_ERROR.test(error.message)) {
          setSkipNetworkUntil(Date.now() + SKIP_AFTER_FAILURE_MS);
        }
        reject(error);
      }
    );
  });
}
