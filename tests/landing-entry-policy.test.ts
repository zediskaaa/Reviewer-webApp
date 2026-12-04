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
  DEMO_SUBJECT_PRESETS,
} from "@/lib/landing/demo-data";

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
