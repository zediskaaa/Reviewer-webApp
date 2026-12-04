import * as fs from "node:fs";
import * as path from "node:path";
import { describe, expect, it } from "vitest";
import {
  APP_SHELL_HEADER,
  extractEntrySignalsFromHeaders,
  resolveUnauthenticatedRootSurface,
} from "@/lib/routing/entry-policy";
import {
  DEMO_CLOZE_CARD,
  DEMO_FLASHCARDS,
  DEMO_OCCLUSION_MASKS,
  DEMO_QUIZ_QUESTIONS,
  DEMO_REAL_QUIZ_RECORDS,
  DEMO_REVIEWER_DOC,
  DEMO_REVIEWER_HIGHLIGHT_SWATCHES,
  DEMO_ROTATION_COVERAGE,
  DEMO_SUBJECT_PRESETS,
} from "@/lib/landing/demo-data";
import {
  LANDING_NAV_SECTIONS,
  resolveActiveLandingSection,
} from "@/lib/ui/landing-scroll-spy";
import { checkQuestionAnswer } from "@/lib/quiz/checker";
import { HIGHLIGHT_PRESETS } from "@/lib/rich-text/schema";
import {
  attachEditorialWheelScroll,
  cancelActiveSmoothScroll,
  computeSectionScrollTarget,
  computeSmoothScrollDuration,
  easeEditorialScroll,
  normalizeWheelDeltaY,
  smoothScrollToY,
  stepSmoothWheelScroll,
} from "@/lib/ui/smooth-scroll";

describe("Landing vs Login unauthenticated entry routing policy", () => {
  it("routes future native mobile app-shell header signals directly to /login regardless of UA", () => {
    const decision = resolveUnauthenticatedRootSurface({
      appShellHeader: "ios",
      secChUaMobile: "?0",
      userAgent:
        "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 Safari/605.1.15",
    });

    expect(decision).toEqual({
      surface: "login",
      reason: "native-app-shell-header",
    });
  });

  it("routes future native mobile app-shell cookie signals directly to /login", () => {
    const decision = resolveUnauthenticatedRootSurface({
      appShellCookie: "android",
      secChUaMobile: "?0",
    });

    expect(decision).toEqual({
      surface: "login",
      reason: "native-app-shell-cookie",
    });
  });

  it("ignores explicitly disabled app-shell values and falls through cleanly", () => {
    const decision = resolveUnauthenticatedRootSurface({
      appShellHeader: "false",
      appShellCookie: "browser",
      secChUaMobile: "?0",
    });

    expect(decision).toEqual({
      surface: "landing",
      reason: "desktop-browser",
    });
  });

  it("uses Sec-CH-UA-Mobile client hint when present", () => {
    expect(
      resolveUnauthenticatedRootSurface({
        secChUaMobile: "?1",
      })
    ).toEqual({
      surface: "login",
      reason: "client-hint-mobile",
    });

    expect(
      resolveUnauthenticatedRootSurface({
        secChUaMobile: "?0",
      })
    ).toEqual({
      surface: "landing",
      reason: "desktop-browser",
    });
  });

  it("preserves mobile browser login redirect via conservative fallback UAs", () => {
    const mobileUAs = [
      "Mozilla/5.0 (iPhone; CPU iPhone OS 17_4 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.4 Mobile/15E148 Safari/604.1",
      "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/124.0.0.0 Mobile/15E148 Safari/604.1",
      "Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Mobile Safari/537.36",
      "Mozilla/5.0 (Android 14; Mobile; rv:124.0) Gecko/124.0 Firefox/124.0",
    ];

    for (const userAgent of mobileUAs) {
      expect(resolveUnauthenticatedRootSurface({ userAgent })).toEqual({
        surface: "login",
        reason: "mobile-browser-ua",
      });
    }
  });

  it("serves the editorial landing page to desktop browsers, laptops, and social/SEO crawlers", () => {
    const desktopAndCrawlerUAs = [
      "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36",
      "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.4 Safari/605.1.15",
      "Mozilla/5.0 (X11; Linux x86_64; rv:124.0) Gecko/20100101 Firefox/124.0",
      "Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)",
      "Twitterbot/1.0",
      "facebookexternalhit/1.1 (+http://www.facebook.com/externalhit_uatext.php)",
    ];

    for (const userAgent of desktopAndCrawlerUAs) {
      expect(resolveUnauthenticatedRootSurface({ userAgent })).toEqual({
        surface: "landing",
        reason: "desktop-browser",
      });
    }
  });

  it("extracts normalized signals from a Headers-compatible store", () => {
    const headers = new Headers({
      [APP_SHELL_HEADER]: "capacitor",
      "sec-ch-ua-mobile": "?0",
      "user-agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64)",
    });

    const signals = extractEntrySignalsFromHeaders(headers, null);
    expect(signals.appShellHeader).toBe("capacitor");
    expect(resolveUnauthenticatedRootSurface(signals).surface).toBe("login");
  });
});

describe("Local landing demonstration dataset (zero remote egress)", () => {
  it("contains complete static sample items with zero external URLs", () => {
    expect(DEMO_SUBJECT_PRESETS.length).toBeGreaterThanOrEqual(3);
    expect(DEMO_FLASHCARDS.length).toBeGreaterThanOrEqual(3);
    expect(DEMO_OCCLUSION_MASKS.length).toBeGreaterThanOrEqual(3);
    expect(DEMO_QUIZ_QUESTIONS.length).toBeGreaterThanOrEqual(3);
    expect(
      DEMO_CLOZE_CARD.segments.filter((segment) => segment.type === "blank").length
    ).toBeGreaterThanOrEqual(2);

    for (const question of DEMO_QUIZ_QUESTIONS) {
      expect(question.correctIndex).toBeGreaterThanOrEqual(0);
      expect(question.correctIndex).toBeLessThan(question.options.length);
    }

    const serialized = JSON.stringify({
      DEMO_SUBJECT_PRESETS,
      DEMO_FLASHCARDS,
      DEMO_CLOZE_CARD,
      DEMO_OCCLUSION_MASKS,
      DEMO_QUIZ_QUESTIONS,
    });
    expect(serialized).not.toMatch(/https?:\/\//i);
  });
});

describe("Landing smooth-scroll navigation math", () => {
  it("eases monotonically from 0 to 1 and clamps out-of-range inputs", () => {
    expect(easeEditorialScroll(-0.5)).toBe(0);
    expect(easeEditorialScroll(0)).toBe(0);
    expect(easeEditorialScroll(0.5)).toBeCloseTo(0.5, 4);
    expect(easeEditorialScroll(1)).toBe(1);
    expect(easeEditorialScroll(1.5)).toBe(1);
    expect(easeEditorialScroll(0.25)).toBeLessThan(easeEditorialScroll(0.5));
    expect(easeEditorialScroll(0.5)).toBeLessThan(easeEditorialScroll(0.75));
  });

  it("scales scroll duration calmly within [820ms, 1360ms] (and 580–880ms under reduced motion) while skipping trivial hops", () => {
    expect(computeSmoothScrollDuration(0)).toBe(0);
    expect(computeSmoothScrollDuration(2)).toBe(0);
    expect(computeSmoothScrollDuration(100)).toBe(820);
    expect(computeSmoothScrollDuration(900)).toBeGreaterThan(820);
    expect(computeSmoothScrollDuration(900)).toBeLessThan(1360);
    expect(computeSmoothScrollDuration(5000)).toBe(1360);
    // Reduced motion still provides a calm, non-rushed glide for explicit clicks
    expect(computeSmoothScrollDuration(1200, true)).toBeGreaterThanOrEqual(580);
    expect(computeSmoothScrollDuration(1200, true)).toBeLessThanOrEqual(880);
  });

  it("normalizes wheel deltas and steps manual wheel damping smoothly without overshoot", () => {
    expect(normalizeWheelDeltaY(120, 0, 900)).toBe(120);
    expect(normalizeWheelDeltaY(3, 1, 900)).toBe(108);
    expect(normalizeWheelDeltaY(1, 2, 1000)).toBe(850);

    const step1 = stepSmoothWheelScroll(0, 300, 1 / 60);
    expect(step1.settled).toBe(false);
    expect(step1.nextY).toBeGreaterThan(20);
    expect(step1.nextY).toBeLessThan(100);

    const stepNear = stepSmoothWheelScroll(299.8, 300, 1 / 60);
    expect(stepNear.settled).toBe(true);
    expect(stepNear.nextY).toBe(300);
  });

  it("computes header-offset section scroll targets clamped at >= 0", () => {
    expect(computeSectionScrollTarget(640, 200, 76)).toBe(764);
    expect(computeSectionScrollTarget(40, 0, 76)).toBe(0);
  });

  it("animates smoothly frame-by-frame using instant stepping without teleporting even under reduced motion and yields on wheel", () => {
    const originalWindow = globalThis.window;
    const originalDocument = globalThis.document;

    try {
      const listeners = new Map<string, Set<EventListener>>();
      let currentY = 0;
      let nextRafId = 1;
      const rafCallbacks = new Map<number, FrameRequestCallback>();
      const scrollCalls: Array<{ top: number; behavior?: string }> = [];
      let reducedMotionMatches = false;

      const rootEl = {
        scrollHeight: 4000,
        clientWidth: 1440,
        style: { scrollBehavior: "" },
      };

      const fakeWindow = {
        innerHeight: 900,
        get scrollY() {
          return currentY;
        },
        get pageYOffset() {
          return currentY;
        },
        matchMedia: () => ({ matches: reducedMotionMatches }),
        scrollTo: (opts: ScrollToOptions | number, y?: number) => {
          if (typeof opts === "number") {
            currentY = y ?? 0;
            scrollCalls.push({ top: currentY });
          } else {
            currentY = opts.top ?? 0;
            scrollCalls.push({ top: currentY, behavior: opts.behavior });
          }
        },
        requestAnimationFrame: (cb: FrameRequestCallback) => {
          const id = nextRafId++;
          rafCallbacks.set(id, cb);
          return id;
        },
        cancelAnimationFrame: (id: number) => {
          rafCallbacks.delete(id);
        },
        addEventListener: (type: string, fn: EventListener) => {
          if (!listeners.has(type)) listeners.set(type, new Set());
          listeners.get(type)!.add(fn);
        },
        removeEventListener: (type: string, fn: EventListener) => {
          listeners.get(type)?.delete(fn);
        },
      };

      const fakeDocument = {
        documentElement: rootEl,
      };

      Object.defineProperty(globalThis, "window", {
        value: fakeWindow,
        configurable: true,
      });
      Object.defineProperty(globalThis, "document", {
        value: fakeDocument,
        configurable: true,
      });

      const flushFrame = (timestamp: number) => {
        const pending = Array.from(rafCallbacks.entries());
        rafCallbacks.clear();
        for (const [, cb] of pending) {
          cb(timestamp);
        }
      };

      // 1. Standard motion: calm multi-frame glide to y = 1200 using behavior: "instant"
      let completed = false;
      smoothScrollToY(1200, { onComplete: () => { completed = true; } });
      expect(rootEl.style.scrollBehavior).toBe("auto");

      flushFrame(1000); // t = 0
      flushFrame(1300); // t = 300ms
      flushFrame(1540); // t = 540ms (mid-glide)
      expect(currentY).toBeGreaterThan(100);
      expect(currentY).toBeLessThan(1100);
      expect(completed).toBe(false);

      flushFrame(2400); // complete
      expect(currentY).toBe(1200);
      expect(completed).toBe(true);
      expect(rootEl.style.scrollBehavior).toBe("");
      expect(scrollCalls.every((c) => c.behavior === "instant")).toBe(true);

      // 2. Reduced motion (e.g. Windows animation toggle off): still glides calmly over multiple frames
      reducedMotionMatches = true;
      scrollCalls.length = 0;
      smoothScrollToY(0);
      flushFrame(3000);
      flushFrame(3360); // mid-glide (~halfway through ~712ms duration)
      expect(currentY).toBeGreaterThan(100);
      expect(currentY).toBeLessThan(1100);
      flushFrame(4000);
      expect(currentY).toBe(0);

      // 3. Manual damped wheel scroll glides smoothly across multiple frames & preserves ctrl+wheel zoom
      const detachWheel = attachEditorialWheelScroll();
      let prevented = false;
      for (const fn of listeners.get("wheel") ?? []) {
        fn({
          deltaY: 200,
          deltaX: 0,
          deltaMode: 0,
          ctrlKey: false,
          metaKey: false,
          defaultPrevented: false,
          target: null,
          preventDefault: () => {
            prevented = true;
          },
        } as unknown as Event);
      }
      expect(prevented).toBe(true);
      flushFrame(5000);
      const wheelMidY = currentY;
      expect(wheelMidY).toBeGreaterThan(10);
      expect(wheelMidY).toBeLessThan(190);
      flushFrame(5050);
      expect(currentY).toBeGreaterThan(wheelMidY);

      // Ctrl+wheel (pinch zoom) must NOT be prevented
      let zoomPrevented = false;
      for (const fn of listeners.get("wheel") ?? []) {
        fn({
          deltaY: -100,
          deltaX: 0,
          deltaMode: 0,
          ctrlKey: true,
          metaKey: false,
          defaultPrevented: false,
          target: null,
          preventDefault: () => {
            zoomPrevented = true;
          },
        } as unknown as Event);
      }
      expect(zoomPrevented).toBe(false);
      detachWheel();
      expect(rootEl.style.scrollBehavior).toBe("");

      // 4. Manual wheel interrupt during programmatic nav scroll yields cleanly
      let interrupted = false;
      smoothScrollToY(2000, { onInterrupt: () => { interrupted = true; } });
      flushFrame(6000);
      for (const fn of listeners.get("wheel") ?? []) {
        fn({} as Event);
      }
      expect(interrupted).toBe(true);
      expect(rafCallbacks.size).toBe(0);
      expect(rootEl.style.scrollBehavior).toBe("");

      cancelActiveSmoothScroll(false);
    } finally {
      Object.defineProperty(globalThis, "window", {
        value: originalWindow,
        configurable: true,
      });
      Object.defineProperty(globalThis, "document", {
        value: originalDocument,
        configurable: true,
      });
    }
  });
});

describe("Landing scroll-spy active navigation & authentic product previews", () => {
  const sections = [
    { id: "features" as const, top: 820 },
    { id: "experience" as const, top: 3200 },
    { id: "about" as const, top: 4300 },
    { id: "download" as const, top: 5100 },
  ];

  it("keeps Hero clear, tracks Features -> Experience -> About -> Download monotonically, and activates final section at page bottom", () => {
    expect(LANDING_NAV_SECTIONS.map((s) => s.id)).toEqual([
      "features",
      "experience",
      "about",
      "download",
    ]);

    expect(
      resolveActiveLandingSection({
        scrollY: 0,
        viewportHeight: 900,
        documentHeight: 6200,
        headerHeight: 68,
        sections,
      })
    ).toBeNull();

    expect(
      resolveActiveLandingSection({
        scrollY: 900,
        viewportHeight: 900,
        documentHeight: 6200,
        headerHeight: 68,
        sections,
      })
    ).toBe("features");

    expect(
      resolveActiveLandingSection({
        scrollY: 3100,
        viewportHeight: 900,
        documentHeight: 6200,
        headerHeight: 68,
        sections,
      })
    ).toBe("experience");

    expect(
      resolveActiveLandingSection({
        scrollY: 4200,
        viewportHeight: 900,
        documentHeight: 6200,
        headerHeight: 68,
        sections,
      })
    ).toBe("about");

    expect(
      resolveActiveLandingSection({
        scrollY: 5300,
        viewportHeight: 900,
        documentHeight: 6200,
        headerHeight: 68,
        sections,
      })
    ).toBe("download");
  });

  it("validates authentic reusable component payloads and prevents torn inline Cloze marks", () => {
    expect(DEMO_REVIEWER_HIGHLIGHT_SWATCHES.map((s) => s.id)).toEqual(
      Object.keys(HIGHLIGHT_PRESETS)
    );

    expect(JSON.stringify(DEMO_REVIEWER_DOC)).not.toContain('"type":"cloze"');
    expect(JSON.stringify(DEMO_CLOZE_CARD.doc)).toContain('"group":1');
    expect(JSON.stringify(DEMO_CLOZE_CARD.doc)).toContain('"group":2');

    expect(DEMO_REAL_QUIZ_RECORDS.length).toBeGreaterThanOrEqual(3);
    const first = DEMO_REAL_QUIZ_RECORDS[0]!;
    expect(
      checkQuestionAnswer(first, { type: "multiple_choice", choiceId: "b" })
        .isCorrect
    ).toBe(true);
    expect(
      checkQuestionAnswer(first, { type: "multiple_choice", choiceId: "a" })
        .isCorrect
    ).toBe(false);
    expect(DEMO_ROTATION_COVERAGE.total).toBeGreaterThan(100);

    const css = fs.readFileSync(
      path.resolve(__dirname, "..", "app/globals.css"),
      "utf8"
    );
    expect(css).toContain('content: "c" attr(data-cloze-group) "\\00a0"');
    expect(css).toContain("box-decoration-break: clone");
  });
});
