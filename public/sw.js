/* eslint-disable no-restricted-globals */
/**
 * Folionz Production Service Worker (v1)
 *
 * Security & privacy invariants:
 * - NEVER caches authenticated API routes (/api/*), auth handlers (/auth/*),
 *   Supabase endpoints, Cloudflare R2 signed image URLs, Next.js RSC/Server Action
 *   payloads, or non-GET mutations.
 * - ONLY caches immutable static assets (/_next/static/*), public branding icons,
 *   the web manifest, and the static /offline fallback document.
 * - Supports controlled updates (SKIP_WAITING) and explicit cache clearing
 *   (CLEAR_RUNTIME_CACHES) on logout or account switching.
 */

const SW_VERSION = "folionz-sw-v2";
const STATIC_CACHE = `${SW_VERSION}-static`;
const OFFLINE_URL = "/offline";

const PRECACHE_URLS = [
  OFFLINE_URL,
  "/manifest.webmanifest",
  "/folion-logo.png",
  "/icons/folionz-splash-logo.png",
  "/icons/icon-192.png",
  "/icons/icon-512.png",
  "/icons/apple-touch-icon-180.png",
];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches
      .open(STATIC_CACHE)
      .then((cache) =>
        Promise.allSettled(
          PRECACHE_URLS.map((url) =>
            cache.add(new Request(url, { cache: "reload" }))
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
            .filter((key) => key.startsWith("folionz-sw-") && key !== STATIC_CACHE)
            .map((key) => caches.delete(key))
        )
      )
      .then(() => self.clients.claim())
  );
});

self.addEventListener("message", (event) => {
  const data = event.data;
  if (!data || typeof data !== "object") return;

  if (data.type === "SKIP_WAITING") {
    self.skipWaiting();
    return;
  }

  if (data.type === "CLEAR_RUNTIME_CACHES") {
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

self.addEventListener("fetch", (event) => {
  const request = event.request;

  // Only handle GET requests on the same origin
  if (request.method !== "GET") return;

  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;
  if (isPrivateOrDynamicPath(url.pathname, request)) return;

  // 1. Top-level document navigations: Network-First with graceful /offline fallback.
  // Never cache authenticated workspace HTML responses inside the service worker.
  if (request.mode === "navigate") {
    event.respondWith(
      fetch(request).catch(async () => {
        const cachedOffline = await caches.match(OFFLINE_URL);
        if (cachedOffline) return cachedOffline;
        return new Response(
          "<!doctype html><html lang='en'><head><meta charset='utf-8'><meta name='viewport' content='width=device-width,initial-scale=1'><title>folionz — Offline</title></head><body style='font-family:system-ui,sans-serif;padding:2rem;text-align:center'><h1>You are offline</h1><p>Reconnect to the internet to continue syncing folionz.</p></body></html>",
          {
            status: 503,
            headers: { "Content-Type": "text/html; charset=utf-8" },
          }
        );
      })
    );
    return;
  }

  // 2. Hashed Next.js static bundles: Cache-First (content-hashed, immutable)
  if (isImmutableNextStatic(url.pathname)) {
    event.respondWith(
      caches.match(request).then(async (cached) => {
        if (cached) return cached;
        const response = await fetch(request);
        if (response.ok && response.type === "basic") {
          const cache = await caches.open(STATIC_CACHE);
          cache.put(request, response.clone()).catch(() => {});
        }
        return response;
      })
    );
    return;
  }

  // 3. Public brand icons & manifest: Stale-While-Revalidate
  if (isPublicStaticAsset(url.pathname)) {
    event.respondWith(
      caches.match(request).then((cached) => {
        const networkPromise = fetch(request)
          .then(async (response) => {
            if (response.ok && response.type === "basic") {
              const cache = await caches.open(STATIC_CACHE);
              cache.put(request, response.clone()).catch(() => {});
            }
            return response;
          })
          .catch(() => cached);

        return cached || networkPromise;
      })
    );
  }
});
