import { readFileSync } from "node:fs";
import { join } from "node:path";
import vm from "node:vm";
import { describe, expect, it } from "vitest";
import {
  MAX_OFFLINE_REVIEWERS,
  OFFLINE_STATIC_PAGES,
  buildOfflinePageList,
  selectOfflineReviewers,
} from "@/lib/offline/prepare-offline";
import type { CatalogSnapshot } from "@/types/database";

interface ServiceWorkerInternals {
  isOfflinePagePath: (pathname: string) => boolean;
  extractStaticAssetUrls: (html: string) => Set<string>;
  isSavablePage: (response: unknown, url: URL) => boolean;
  pageCacheKey: (url: URL) => string;
  stampResponse: (response: Response) => Response;
  handleNavigationSafely: (event: unknown) => Promise<Response>;
  savePageWithAssets: (
    url: URL,
    response: Response,
    generation: number
  ) => Promise<Set<string> | null>;
  preferNetworkForNextNavigation: () => void;
}

/** Loads public/sw.js in a sandbox so its helpers can be checked directly. */
function loadServiceWorker(
  caches: Record<string, unknown> = {
    open: () => Promise.reject(new Error("storage unavailable")),
    match: () => Promise.resolve(undefined),
  },
  fetch: () => Promise<unknown> = () => Promise.reject(new Error("no network in tests")),
  online = true
): ServiceWorkerInternals {
  const source = readFileSync(join(process.cwd(), "public/sw.js"), "utf8");
  const context = vm.createContext({
    self: {
      addEventListener: () => {},
      location: { origin: "https://folionz.test" },
      navigator: { onLine: online },
    },
    caches,
    fetch,
    Headers,
    Response,
    URL,
    Set,
    Map,
    Promise,
    setTimeout,
    clearTimeout,
  });
  vm.runInContext(source, context);
  return context as unknown as ServiceWorkerInternals;
}

function catalogWith(reviewerCount: number): CatalogSnapshot {
  return {
    userId: "u1",
    version: "v1",
    cachedAt: 0,
    subjects: [
      {
        id: "s1",
        name: "Networking",
        description: null,
        color: null,
        cover_image_id: null,
        cover_position_x: 50,
        cover_position_y: 50,
        created_at: "2026-01-01T00:00:00Z",
        updated_at: "2026-01-01T00:00:00Z",
      },
    ] as unknown as CatalogSnapshot["subjects"],
    topics: [
      {
        id: "t1",
        subject_id: "s1",
        name: "OSI",
        description: null,
        created_at: "2026-01-01T00:00:00Z",
        updated_at: "2026-01-01T00:00:00Z",
      },
    ] as unknown as CatalogSnapshot["topics"],
    reviewers: Array.from({ length: reviewerCount }, (_, i) => ({
      id: `r${i}`,
      topic_id: "t1",
      title: `Reviewer ${i}`,
      tags: [],
      created_at: "2026-01-01T00:00:00Z",
      // Higher index = more recently updated.
      updated_at: new Date(Date.UTC(2026, 0, 1, 0, i)).toISOString(),
    })) as unknown as CatalogSnapshot["reviewers"],
    questionStats: [],
    totals: { subjects: 1, topics: 1, reviewers: reviewerCount, questions: 0 },
  };
}

describe("Offline access", () => {
  it("keeps the most recently updated reviewers, up to the limit", () => {
    const picked = selectOfflineReviewers(catalogWith(MAX_OFFLINE_REVIEWERS + 5));
    expect(picked).toHaveLength(MAX_OFFLINE_REVIEWERS);
    expect(picked[0]!.id).toBe(`r${MAX_OFFLINE_REVIEWERS + 4}`);
    expect(picked.map((r) => r.id)).not.toContain("r0");
  });

  it("lists every workspace page plus reviewer, subject and topic pages", () => {
    const pages = buildOfflinePageList(catalogWith(2));
    for (const page of OFFLINE_STATIC_PAGES) expect(pages).toContain(page);
    expect(pages).toContain("/reviewers/r0");
    expect(pages).toContain("/reviewers/r1");
    expect(pages).toContain("/subjects/s1");
    expect(pages).toContain("/subjects/s1/topics/t1");
  });

  it("lets the service worker save exactly the pages the app asks for", () => {
    const sw = loadServiceWorker();
    for (const page of buildOfflinePageList(catalogWith(3))) {
      expect(sw.isOfflinePagePath(page)).toBe(true);
    }
    for (const page of ["/import", "/login", "/api/health", "/auth/callback", "/reviewers/a/b"]) {
      expect(sw.isOfflinePagePath(page)).toBe(false);
    }
    // Query strings share the saved copy of their page.
    expect(sw.pageCacheKey(new URL("https://folionz.test/quiz?mode=exam"))).toBe(
      "https://folionz.test/quiz"
    );
  });

  it("finds the bundles a saved page needs, including ones inside page data", () => {
    const sw = loadServiceWorker();
    const html = [
      '<script src="/_next/static/chunks/main-app.js?dpl=dpl_1" async></script>',
      '<link rel="stylesheet" href="/_next/static/css/app.css"/>',
      '<script>self.__next_f.push([1,"{\\"chunks\\":[\\"/_next/static/chunks/page-abc.js\\"]}"])</script>',
    ].join("");
    const assets = Array.from(sw.extractStaticAssetUrls(html)).sort();
    expect(assets).toEqual([
      "/_next/static/chunks/main-app.js?dpl=dpl_1",
      "/_next/static/chunks/page-abc.js",
      "/_next/static/css/app.css",
    ]);
  });

  it("never saves a redirect to another page, such as a signed-out bounce to login", () => {
    const sw = loadServiceWorker();
    const url = new URL("https://folionz.test/reviewers");
    const page = (overrides: Record<string, unknown>) => ({
      ok: true,
      type: "basic",
      redirected: false,
      url: url.toString(),
      headers: new Headers({ "Content-Type": "text/html; charset=utf-8" }),
      ...overrides,
    });
    expect(sw.isSavablePage(page({}), url)).toBe(true);
    expect(
      sw.isSavablePage(page({ redirected: true, url: "https://folionz.test/login" }), url)
    ).toBe(false);
    expect(sw.isSavablePage(page({ ok: false }), url)).toBe(false);
    expect(
      sw.isSavablePage(page({ headers: new Headers({ "Content-Type": "application/json" }) }), url)
    ).toBe(false);
  });

  it("drops the network's length and encoding headers from a saved page", () => {
    const sw = loadServiceWorker();
    const stamped = sw.stampResponse(
      new Response("<html></html>", {
        headers: {
          "Content-Type": "text/html",
          "Content-Length": "5",
          "Content-Encoding": "br",
        },
      })
    );
    expect(stamped.headers.get("Content-Length")).toBeNull();
    expect(stamped.headers.get("Content-Encoding")).toBeNull();
    expect(stamped.headers.get("x-folionz-cached-at")).not.toBeNull();
  });

  it("always answers a page visit with a page, never an error, so the Android app keeps it", async () => {
    const sw = loadServiceWorker();
    const event = {
      request: new Request("https://folionz.test/reviewers"),
      waitUntil: () => {
        throw new Error("event finished");
      },
    };
    const response = await sw.handleNavigationSafely(event);
    expect(response.status).toBe(200);
    expect(await response.text()).toContain("You are offline");
  });

  it("saves a page only when its bundles were saved too", async () => {
    const stored: string[] = [];
    const cache = {
      match: async () => undefined,
      keys: async () => [],
      put: async (key: string) => void stored.push(key),
    };
    const page = () =>
      new Response('<script src="/_next/static/chunks/a.js"></script>', {
        headers: { "Content-Type": "text/html" },
      });
    const url = new URL("https://folionz.test/quiz");

    const broken = loadServiceWorker({ open: async () => cache });
    expect(await broken.savePageWithAssets(url, page(), 0)).toBeNull();
    expect(stored).toEqual([]);

    const working = loadServiceWorker({ open: async () => cache }, async () => {
      const response = new Response("code");
      Object.defineProperty(response, "type", { value: "basic" });
      return response;
    });
    expect(await working.savePageWithAssets(url, page(), 0)).not.toBeNull();
    expect(stored).toEqual(["/_next/static/chunks/a.js", "https://folionz.test/quiz"]);
  });

  it("opens the new deployment after Refresh, even where it would open the saved copy", async () => {
    const pageCache = {
      match: async () => new Response("saved older page"),
      keys: async () => [],
      put: async () => {},
    };
    // A phone that reports itself offline while the network still answers
    const sw = loadServiceWorker(
      { open: async () => pageCache, match: async () => undefined },
      async () => new Response("new deployment", { headers: { "Content-Type": "text/html" } }),
      false
    );
    const visit = () =>
      sw.handleNavigationSafely({
        request: new Request("https://folionz.test/flashcards"),
        waitUntil: () => {},
      });

    expect(await (await visit()).text()).toBe("saved older page");
    sw.preferNetworkForNextNavigation();
    expect(await (await visit()).text()).toBe("new deployment");
    // Only the one refresh skips the saved copy
    expect(await (await visit()).text()).toBe("saved older page");
  });
});
