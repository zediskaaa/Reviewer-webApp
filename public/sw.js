/* eslint-disable no-restricted-globals */
/**
 * Folionz Service Worker (v5): offline study
 *
 * What it caches:
 * - Hashed Next.js bundles (/_next/static/*), brand icons, the manifest and the
 *   /offline fallback page.
 * - The signed-in workspace pages (Home, Subjects, Reviewers, Flashcards,
 *   Memorize, Quiz, Mistakes, Bookmarks, Settings and the reviewer, subject and
 *   topic detail pages), so the app opens without a connection. Study data
 *   itself lives in IndexedDB (lib/cache); these pages hold only the app shell.
 *
 * In-app navigations (RSC requests) are never cached, but are given up on early
 * when the network is gone, so the router opens the saved page instead.
 *
 * What it never caches: /api/*, /auth/*, Supabase or R2 requests, RSC and
 * Server Action payloads, redirects (for example a signed-out visit that is
 * sent to /login) and non-GET requests.
 *
 * Every cache is removed on sign-out or account switch (CLEAR_RUNTIME_CACHES).
 */

// Cache names stay stable across worker versions so saved pages and the
// bundles they reference survive an update; a new version only prunes.
const STATIC_CACHE = "folionz-sw-static";
const PAGE_CACHE = "folionz-sw-pages";
const KEEP_CACHES = new Set([STATIC_CACHE, PAGE_CACHE]);
const OFFLINE_URL = "/offline";

// Online navigations wait this long for the network before the saved copy is
// shown instead (slow or captive connections).
const NAVIGATION_TIMEOUT_MS = 4000;
// The same for moving between pages inside the app.
const CLIENT_NAVIGATION_TIMEOUT_MS = 6000;
// With no saved copy to show, wait this long before the offline page.
const UNSAVED_NAVIGATION_TIMEOUT_MS = 25000;
// After a failed attempt, saved copies open at once for this long.
const SKIP_NETWORK_AFTER_FAILURE_MS = 60000;
// One download may not hold up the rest of the offline download.
const WARM_REQUEST_TIMEOUT_MS = 30000;
// Bundles no saved page refers to are dropped after this long.
const STATIC_MAX_UNREFERENCED_AGE_MS = 30 * 24 * 60 * 60 * 1000;
const CACHED_AT_HEADER = "x-folionz-cached-at";
const SUBSTITUTE_META = "folionz-offline-substitute";

let skipNetworkUntil = 0;
// Set when the person taps Refresh on the update notice: their next page load
// waits for the new deployment instead of reopening the saved, older copy.
let preferNetworkUntil = 0;
const PREFER_NETWORK_MS = 30000;
// Goes up when the caches are cleared, so a running download stops saving.
let cacheGeneration = 0;

const PRECACHE_URLS = [
  OFFLINE_URL,
  "/manifest.webmanifest",
  "/folion-logo.png",
  "/icons/folionz-splash-logo.png",
  "/icons/icon-192.png",
  "/icons/icon-512.png",
  "/icons/apple-touch-icon-180.png",
];

const OFFLINE_PAGE_PATHS = new Set([
  "/",
  "/subjects",
  "/reviewers",
  "/flashcards",
  "/memorize",
  "/quiz",
  "/mistakes",
  "/bookmarks",
  "/settings",
]);
const OFFLINE_PAGE_PATTERNS = [
  /^\/reviewers\/[^/]+$/,
  /^\/subjects\/[^/]+$/,
  /^\/subjects\/[^/]+\/topics\/[^/]+$/,
];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches
      .open(STATIC_CACHE)
      .then((cache) =>
        Promise.allSettled(
          PRECACHE_URLS.map((url) =>
            fetch(new Request(url, { cache: "reload" })).then((response) =>
              response.ok ? cache.put(url, stampResponse(response)) : undefined
            )
          )
        )
      )
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter((key) => key.startsWith("folionz-sw-") && !KEEP_CACHES.has(key))
            .map((key) => caches.delete(key))
        )
      )
      .then(() => self.clients.claim())
  );
});

self.addEventListener("message", (event) => {
  const data = event.data;
  if (!data || typeof data !== "object") return;
  const replyPort = event.ports && event.ports[0];

  if (data.type === "SKIP_WAITING") {
    self.skipWaiting();
    return;
  }

  if (data.type === "PREFER_NETWORK") {
    preferNetworkForNextNavigation();
    if (replyPort) replyPort.postMessage({ ok: true });
    return;
  }

  if (data.type === "CLEAR_RUNTIME_CACHES") {
    cacheGeneration += 1;
    event.waitUntil(
      caches
        .keys()
        .then((keys) =>
          Promise.all(
            keys
              .filter((key) => key.startsWith("folionz-sw-"))
              .map((key) => caches.delete(key))
          )
        )
    );
    return;
  }

  if (data.type === "WARM_PAGES") {
    const urls = Array.isArray(data.urls) ? data.urls : [];
    const keep = Array.isArray(data.keep) ? data.keep : null;
    const assets = Array.isArray(data.assets)
      ? data.assets.filter((a) => typeof a === "string" && a.startsWith("/_next/static/"))
      : [];
    event.waitUntil(
      warmPages(urls, { refresh: data.refresh === true, keep, assets })
        .then((result) => {
          if (replyPort) replyPort.postMessage({ ok: true, ...result });
        })
        .catch(() => {
          if (replyPort) replyPort.postMessage({ ok: false, saved: 0, failed: urls.length });
        })
    );
    return;
  }

  if (data.type === "GET_OFFLINE_STATUS") {
    event.waitUntil(
      caches
        .open(PAGE_CACHE)
        .then((cache) => cache.keys())
        .then((keys) => {
          if (replyPort) replyPort.postMessage({ ok: true, pages: keys.length });
        })
    );
  }
});

function isImmutableNextStatic(pathname) {
  return pathname.startsWith("/_next/static/");
}

function isPublicStaticAsset(pathname) {
  return (
    pathname === "/manifest.webmanifest" ||
    pathname === "/folion-logo.png" ||
    pathname === "/icon.png" ||
    pathname === "/apple-icon.png" ||
    pathname.startsWith("/icons/")
  );
}

function isOfflinePagePath(pathname) {
  if (OFFLINE_PAGE_PATHS.has(pathname)) return true;
  return OFFLINE_PAGE_PATTERNS.some((pattern) => pattern.test(pathname));
}

function isPrivateOrDynamicPath(pathname, request) {
  if (
    pathname.startsWith("/api/") ||
    pathname.startsWith("/auth/") ||
    pathname.startsWith("/_next/data/") ||
    pathname.startsWith("/_next/image")
  ) {
    return true;
  }
  // Never intercept Next.js App Router RSC streams or Server Actions
  if (
    request.headers.get("RSC") === "1" ||
    request.headers.get("Next-Action") ||
    request.headers.get("Next-Router-State-Tree")
  ) {
    return true;
  }
  return false;
}

/** Saved pages are keyed by path only, so /quiz?mode=exam opens the saved /quiz. */
function pageCacheKey(url) {
  return new URL(url.pathname, self.location.origin).toString();
}

/**
 * Copies a response with the time it was saved, used for pruning. The body is
 * already decoded here, so the network's length and encoding headers no longer
 * describe it; a stale length can make the WebView reject the saved page.
 */
function stampResponse(response) {
  const headers = new Headers(response.headers);
  headers.delete("Content-Length");
  headers.delete("Content-Encoding");
  headers.set(CACHED_AT_HEADER, String(Date.now()));
  return new Response(response.body, {
    status: response.status,
    statusText: response.statusText,
    headers,
  });
}

function isSavablePage(response, url) {
  if (!response || !response.ok || response.type !== "basic") return false;
  // A redirect means the visitor is signed out or bounced elsewhere.
  if (response.redirected) {
    const finalUrl = new URL(response.url);
    if (finalUrl.pathname !== url.pathname) return false;
  }
  const contentType = response.headers.get("Content-Type") || "";
  return contentType.includes("text/html");
}

async function savePage(url, response) {
  const cache = await caches.open(PAGE_CACHE);
  await cache.put(pageCacheKey(url), stampResponse(response));
}

async function matchSavedPage(url) {
  const cache = await caches.open(PAGE_CACHE);
  return cache.match(pageCacheKey(url), { ignoreVary: true, ignoreSearch: true });
}

async function offlineFallback() {
  const cachedOffline = await caches.match(OFFLINE_URL, { ignoreVary: true });
  if (cachedOffline) return cachedOffline;
  return new Response(
    "<!doctype html><html lang='en'><head><meta charset='utf-8'><meta name='viewport' content='width=device-width,initial-scale=1'><title>folionz — Offline</title></head><body style='font-family:system-ui,sans-serif;padding:2rem;text-align:center'><h1>You are offline</h1><p>Reconnect to the internet to open this page.</p></body></html>",
    {
      // Not an error status: the Android app replaces any error page with its
      // own "Unable to reach Folionz" screen, which cannot open saved pages.
      status: 200,
      headers: { "Content-Type": "text/html; charset=utf-8" },
    }
  );
}

function withTimeout(promise, ms) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error("timeout")), ms);
    promise.then(
      (value) => {
        clearTimeout(timer);
        resolve(value);
      },
      (error) => {
        clearTimeout(timer);
        reject(error);
      }
    );
  });
}

/** Keeps the worker alive for background work without ever failing the response. */
function extendLifetime(event, promise) {
  try {
    event.waitUntil(promise);
  } catch {
    // The event already finished; the work still runs.
  }
}

/**
 * A navigation always gets a page: a failed response here would make the
 * Android app swap in its own offline screen, which cannot open saved pages.
 */
async function handleNavigationSafely(event) {
  try {
    return await handleNavigation(event);
  } catch {
    try {
      const saved = await matchSavedPage(new URL(event.request.url));
      if (saved) return saved;
    } catch {
      // Fall through to the offline page.
    }
    return offlineFallback();
  }
}

function preferNetworkForNextNavigation() {
  skipNetworkUntil = 0;
  preferNetworkUntil = Date.now() + PREFER_NETWORK_MS;
}

function isNetworkDown() {
  return Boolean(self.navigator && self.navigator.onLine === false) || Date.now() < skipNetworkUntil;
}

/** Waits for the network, and remembers for a moment when it does not answer. */
async function fromNetwork(network, timeoutMs) {
  try {
    const response = await withTimeout(network, timeoutMs);
    skipNetworkUntil = 0;
    return response;
  } catch (error) {
    skipNetworkUntil = Date.now() + SKIP_NETWORK_AFTER_FAILURE_MS;
    throw error;
  }
}

async function handleNavigation(event) {
  const request = event.request;
  const url = new URL(request.url);

  if (!isOfflinePagePath(url.pathname)) {
    return fetch(request).catch(() => offlineFallback());
  }

  const generation = cacheGeneration;
  const network = fetch(request).then((response) => {
    skipNetworkUntil = 0;
    if (isSavablePage(response, url)) {
      extendLifetime(event, savePageWithAssets(url, response.clone(), generation).catch(() => {}));
    }
    return response;
  });

  // Handled below; this only stops an unhandled rejection if the lookup fails.
  network.catch(() => {});

  const saved = await matchSavedPage(url);
  if (!saved && !(await hasSubstitute(url))) {
    return withTimeout(network, UNSAVED_NAVIGATION_TIMEOUT_MS).catch(() => offlineFallback());
  }
  const openSaved = async () => {
    extendLifetime(event, network.catch(() => {}));
    return saved || (await substitutePage(url).catch(() => null)) || offlineFallback();
  };

  // A refresh for an update: wait for the new deployment, and fall back to the
  // saved copy only when the network does not answer at all.
  if (Date.now() < preferNetworkUntil) {
    preferNetworkUntil = 0;
    try {
      const response = await withTimeout(network, UNSAVED_NAVIGATION_TIMEOUT_MS);
      if (response.status < 500) return response;
    } catch {
      // Opens the saved copy below.
    }
    return openSaved();
  }

  // Known to be unreachable: open the saved copy at once and let the network
  // settle quietly.
  if (isNetworkDown()) return openSaved();

  try {
    const response = await fromNetwork(network, NAVIGATION_TIMEOUT_MS);
    // A server error (for example a failed deploy) opens the saved copy too.
    if (response.status >= 500) return openSaved();
    return response;
  } catch {
    return openSaved();
  }
}

/** Moving to a workspace page inside the app, not a background prefetch. */
function isClientNavigation(pathname, request) {
  return (
    request.headers.get("RSC") === "1" &&
    !request.headers.get("Next-Router-Prefetch") &&
    !request.headers.get("Next-Router-Segment-Prefetch") &&
    isOfflinePagePath(pathname)
  );
}

/**
 * Passes the request through untouched. Only when the network is gone and the
 * page is saved does it fail early: the Next.js router then opens the page
 * with a normal navigation, which handleNavigation answers from the device.
 */
async function handleClientNavigation(request, url) {
  const network = fetch(request).then((response) => {
    skipNetworkUntil = 0;
    return response;
  });
  network.catch(() => {});
  if (!(await matchSavedPage(url)) && !(await hasSubstitute(url))) return network;
  if (isNetworkDown()) return Response.error();
  try {
    return await fromNetwork(network, CLIENT_NAVIGATION_TIMEOUT_MS);
  } catch {
    return Response.error();
  }
}

/** True when a saved page of the same kind can stand in for this one. */
async function hasSubstitute(url) {
  const pattern = OFFLINE_PAGE_PATTERNS.find((p) => p.test(url.pathname));
  if (!pattern) return false;
  const cache = await caches.open(PAGE_CACHE);
  return (await cache.keys()).some((request) => pattern.test(new URL(request.url).pathname));
}

/**
 * A detail page with no saved copy (for example a reviewer created offline)
 * opens from a saved page of the same kind. The marker tells the app which
 * page was used, so it reads the ids from the real address instead
 * (hooks/use-route-params.ts).
 */
async function substitutePage(url) {
  const pattern = OFFLINE_PAGE_PATTERNS.find((p) => p.test(url.pathname));
  if (!pattern) return null;
  const cache = await caches.open(PAGE_CACHE);
  for (const request of await cache.keys()) {
    const templatePath = new URL(request.url).pathname;
    if (!pattern.test(templatePath)) continue;
    const response = await cache.match(request, { ignoreVary: true });
    if (!response) continue;
    const html = await response.text();
    const marker = `<meta name="${SUBSTITUTE_META}" content="${templatePath}">`;
    const patched = html.replace(/<head([^>]*)>/i, (head) => head + marker);
    const headers = new Headers(response.headers);
    headers.delete("Content-Length");
    return new Response(patched, { status: 200, headers });
  }
  return null;
}

/** Finds every hashed bundle a page loads, so it can open offline. */
function extractStaticAssetUrls(html) {
  const found = new Set();
  const pattern = /\/_next\/static\/[^"'\s)\\]+/g;
  let match;
  while ((match = pattern.exec(html)) !== null) {
    found.add(match[0]);
  }
  return found;
}

/** Fonts and images a stylesheet loads, as paths on this site. */
function extractStylesheetAssetUrls(css, stylesheetPath) {
  const found = new Set();
  const pattern = /url\(\s*["']?([^"')]+)["']?\s*\)/g;
  let match;
  while ((match = pattern.exec(css)) !== null) {
    if (match[1].startsWith("data:")) continue;
    const url = new URL(match[1], new URL(stylesheetPath, self.location.origin));
    if (url.origin === self.location.origin && isImmutableNextStatic(url.pathname)) {
      found.add(url.pathname + url.search);
    }
  }
  return found;
}

/**
 * Saves the bundles a page needs. Resolves to false when one could not be
 * downloaded, because the page would then open offline but not work.
 * `done` collects what is already handled in this run.
 */
async function cacheStaticAssets(paths, done = new Set()) {
  const cache = await caches.open(STATIC_CACHE);
  const queue = [...paths].filter((path) => !done.has(path));
  let complete = true;

  const worker = async () => {
    while (queue.length > 0) {
      const path = queue.shift();
      if (done.has(path)) continue;
      done.add(path);
      try {
        let response = await cache.match(path, { ignoreVary: true });
        if (!response) {
          const fetched = await withTimeout(fetch(path), WARM_REQUEST_TIMEOUT_MS);
          if (!fetched.ok || fetched.type !== "basic") {
            // A missing file (404) is a removed build or a false match; anything
            // else may work on the next try.
            if (fetched.status !== 404) {
              complete = false;
              done.delete(path);
            }
            continue;
          }
          response = stampResponse(fetched);
          await cache.put(path, response.clone());
        }
        if (/\.css(\?|$)/.test(path)) {
          queue.push(...extractStylesheetAssetUrls(await response.text(), path));
        }
      } catch {
        complete = false;
        done.delete(path);
      }
    }
  };
  await Promise.all([worker(), worker(), worker(), worker()]);
  return complete;
}

/**
 * Saves a page only after its bundles, so a connection that drops halfway
 * leaves the previous working copy instead of a page that cannot start.
 */
async function savePageWithAssets(url, response, generation, done = new Set()) {
  const html = await response.clone().text();
  const assets = extractStaticAssetUrls(html);
  if (!(await cacheStaticAssets(assets, done))) return null;
  if (generation !== cacheGeneration) return null;
  await savePage(url, response);
  return assets;
}

async function warmOnePage(path, refresh, done, generation) {
  const url = new URL(path, self.location.origin);
  if (url.origin !== self.location.origin || !isOfflinePagePath(url.pathname)) {
    return false;
  }

  const saved = refresh ? null : await matchSavedPage(url);
  if (saved) {
    return cacheStaticAssets(extractStaticAssetUrls(await saved.text()), done);
  }

  const response = await withTimeout(
    fetch(url.toString(), {
      credentials: "same-origin",
      headers: { Accept: "text/html" },
    }),
    WARM_REQUEST_TIMEOUT_MS
  );
  if (!isSavablePage(response, url)) return false;
  return (await savePageWithAssets(url, response, generation, done)) !== null;
}

async function pruneCaches(keepPaths, referencedAssets) {
  // Drop saved pages for content that no longer exists (deleted reviewers etc.).
  if (keepPaths) {
    const keep = new Set(keepPaths.map((p) => pageCacheKey(new URL(p, self.location.origin))));
    const pageCache = await caches.open(PAGE_CACHE);
    for (const request of await pageCache.keys()) {
      const key = pageCacheKey(new URL(request.url));
      if (!keep.has(key)) await pageCache.delete(request);
    }
  }

  // Collect bundles every remaining saved page needs.
  const pageCache = await caches.open(PAGE_CACHE);
  for (const request of await pageCache.keys()) {
    const response = await pageCache.match(request, { ignoreVary: true });
    if (!response) continue;
    for (const asset of extractStaticAssetUrls(await response.text())) {
      referencedAssets.add(asset);
    }
  }

  const staticCache = await caches.open(STATIC_CACHE);
  const now = Date.now();
  for (const request of await staticCache.keys()) {
    const url = new URL(request.url);
    if (!isImmutableNextStatic(url.pathname)) continue;
    if (referencedAssets.has(url.pathname + url.search)) continue;
    const response = await staticCache.match(request, { ignoreVary: true });
    const cachedAt = Number(response && response.headers.get(CACHED_AT_HEADER));
    if (!cachedAt || now - cachedAt > STATIC_MAX_UNREFERENCED_AGE_MS) {
      await staticCache.delete(request);
    }
  }
}

async function warmPages(paths, options) {
  const done = new Set();
  const generation = cacheGeneration;
  const queue = [...new Set(paths)];
  let saved = 0;
  let failed = 0;

  // Two at a time keeps the warm-up light on the server and the phone.
  const worker = async () => {
    while (queue.length > 0) {
      const path = queue.shift();
      if (generation !== cacheGeneration) {
        failed += 1;
        continue;
      }
      try {
        if (await warmOnePage(path, options.refresh, done, generation)) saved += 1;
        else failed += 1;
      } catch {
        failed += 1;
      }
    }
  };
  await Promise.all([worker(), worker()]);

  // Bundles the app loads on demand are kept like page bundles.
  if (generation === cacheGeneration) {
    await cacheStaticAssets(options.assets || [], done);
    // `done` now holds every file the saved pages use, including fonts.
    await pruneCaches(options.keep, done).catch(() => {});
  }
  return { saved, failed };
}

self.addEventListener("fetch", (event) => {
  const request = event.request;

  // Only handle GET requests on the same origin
  if (request.method !== "GET") return;

  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;
  if (isClientNavigation(url.pathname, request)) {
    event.respondWith(handleClientNavigation(request, url));
    return;
  }
  if (isPrivateOrDynamicPath(url.pathname, request)) return;

  // 1. Page navigations: network first; the saved copy when offline or too slow.
  if (request.mode === "navigate") {
    event.respondWith(handleNavigationSafely(event));
    return;
  }

  // 2. Hashed Next.js static bundles: Cache-First (content-hashed, immutable)
  if (isImmutableNextStatic(url.pathname)) {
    event.respondWith(
      caches.match(request, { ignoreVary: true }).then(async (cached) => {
        if (cached) return cached;
        const response = await fetch(request);
        if (response.ok && response.type === "basic") {
          const cache = await caches.open(STATIC_CACHE);
          cache.put(request, stampResponse(response.clone())).catch(() => {});
        }
        return response;
      })
    );
    return;
  }

  // 3. Public brand icons & manifest: Stale-While-Revalidate
  if (isPublicStaticAsset(url.pathname)) {
    event.respondWith(
      caches.match(request, { ignoreVary: true }).then((cached) => {
        const networkPromise = fetch(request)
          .then(async (response) => {
            if (response.ok && response.type === "basic") {
              const cache = await caches.open(STATIC_CACHE);
              cache.put(request, stampResponse(response.clone())).catch(() => {});
            }
            return response;
          })
          .catch(() => cached);

        return cached || networkPromise;
      })
    );
  }
});
