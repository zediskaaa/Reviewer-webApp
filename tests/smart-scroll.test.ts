import * as fs from "node:fs";
import * as path from "node:path";
import { describe, expect, it, vi } from "vitest";
import {
  computeJumpScrollDuration,
  computeMinimalVisibilityScrollDelta,
  computePairVisibilityScrollDelta,
  computeReadingStartScrollDelta,
  computeStudyScrollDuration,
  easeStudyScroll,
} from "@/lib/ui/smart-scroll";
import {
  DEFAULT_QUIZ_PREFERENCES,
  exportLocalStudyData,
  getGlobalSmartAutoScroll,
  getQuizPreferences,
  importLocalStudyData,
  setQuizPreferences,
} from "@/lib/storage/local-store";

describe("Smart Auto-scroll geometric visibility solvers", () => {
  it("never scrolls when target controls are already comfortably visible", () => {
    // Desktop viewport: header ends at 64px, viewport bottom at 900px, rating bar sits at 620..690
    const delta = computeMinimalVisibilityScrollDelta({
      targetTop: 620,
      targetBottom: 690,
      visibleTop: 64,
      visibleBottom: 900,
      currentScrollTop: 120,
      maxScrollTop: 800,
    });
    expect(delta).toBe(0);
  });

  it("scrolls minimally downward to uncover Flashcard rating buttons obstructed by Floating Navigation Dock", () => {
    // Mobile viewport: header bottom = 68px, floating dock top = 740px, bottomPadding = 24px -> safeBottom = 716px
    // Rating bar extends from 680px to 806px -> needs exact 90px scroll downward (preserving answer above!)
    const delta = computeMinimalVisibilityScrollDelta({
      targetTop: 680,
      targetBottom: 806,
      visibleTop: 68,
      visibleBottom: 740,
      currentScrollTop: 80,
      maxScrollTop: 600,
      topPadding: 14,
      bottomPadding: 24,
    });
    expect(delta).toBe(90);
  });

  it("scrolls minimally upward when target is clipped behind the sticky header", () => {
    const delta = computeMinimalVisibilityScrollDelta({
      targetTop: 30,
      targetBottom: 110,
      visibleTop: 68,
      visibleBottom: 740,
      currentScrollTop: 300,
      maxScrollTop: 900,
      topPadding: 14,
      bottomPadding: 20,
    });
    // safeTop = 82 -> needs 30 - 82 = -52px upward
    expect(delta).toBe(-52);
  });

  it("handles elements taller than the safe viewport cleanly without forcing compression", () => {
    // Long explanation from 400..1300 in safe viewport [68..740]
    const alignStart = computeMinimalVisibilityScrollDelta({
      targetTop: 400,
      targetBottom: 1300,
      visibleTop: 68,
      visibleBottom: 740,
      currentScrollTop: 100,
      maxScrollTop: 1500,
      topPadding: 14,
      bottomPadding: 20,
      tallPreference: "start",
    });
    // Aligns top of long explanation cleanly to safeTop (82px): 400 - 82 = +318px
    expect(alignStart).toBe(318);

    // tallPreference: "end" brings the bottom action controls cleanly above safeBottom (720px)
    const alignEnd = computeMinimalVisibilityScrollDelta({
      targetTop: 400,
      targetBottom: 1300,
      visibleTop: 68,
      visibleBottom: 740,
      currentScrollTop: 100,
      maxScrollTop: 1500,
      topPadding: 14,
      bottomPadding: 20,
      tallPreference: "end",
    });
    expect(alignEnd).toBe(580);
  });

  it("brings Practice Quiz feedback + Next button together when they fit, or aligns feedback start when explanation is very tall", () => {
    // Compact feedback (620..730) + Next footer (746..800) fits in safe viewport [68..740] (safeBottom = 718)
    const pairFitDelta = computePairVisibilityScrollDelta({
      primaryTop: 620,
      primaryBottom: 730,
      secondaryTop: 746,
      secondaryBottom: 800,
      visibleTop: 68,
      visibleBottom: 740,
      currentScrollTop: 50,
      maxScrollTop: 900,
      topPadding: 14,
      bottomPadding: 22,
    });
    // Combined bottom 800 -> safeBottom 718 => +82px minimal downward scroll (keeps question visible above!)
    expect(pairFitDelta).toBe(82);

    // Very tall explanation (500..1350) + Next footer (1366..1420) exceeds safeHeight (636px)
    const pairTallDelta = computePairVisibilityScrollDelta({
      primaryTop: 500,
      primaryBottom: 1350,
      secondaryTop: 1366,
      secondaryBottom: 1420,
      visibleTop: 68,
      visibleBottom: 740,
      currentScrollTop: 100,
      maxScrollTop: 1500,
      topPadding: 14,
      bottomPadding: 22,
    });
    // Positions start of feedback (500) cleanly at safeTop (82) => +418px so user reads from top!
    expect(pairTallDelta).toBe(418);

    // Already visible -> 0
    const pairVisibleDelta = computePairVisibilityScrollDelta({
      primaryTop: 420,
      primaryBottom: 560,
      secondaryTop: 576,
      secondaryBottom: 630,
      visibleTop: 68,
      visibleBottom: 740,
      currentScrollTop: 0,
      maxScrollTop: 400,
    });
    expect(pairVisibleDelta).toBe(0);
  });

  it("returns smoothly to reading start after rating a flashcard or navigating questions, preserving context header when it fits", () => {
    // User scrolled down at bottom of previous flashcard: card starts at -180px above viewport
    const returnUpDelta = computeReadingStartScrollDelta({
      cardTop: -180,
      cardBottom: 340,
      contextTop: -230,
      visibleTop: 68,
      visibleBottom: 740,
      currentScrollTop: 420,
      maxScrollTop: 900,
      topPadding: 12,
      bottomPadding: 18,
    });
    // Context + card height (570px) fits in safeHeight (642px) -> aligns contextTop (-230) to safeTop (80) => -310px
    expect(returnUpDelta).toBe(-310);

    // On compact mobile where Top Bar + Question Card exceed viewport height, align card start directly
    const mobileTallDelta = computeReadingStartScrollDelta({
      cardTop: 260,
      cardBottom: 890,
      contextTop: 20,
      visibleTop: 68,
      visibleBottom: 740,
      currentScrollTop: 0,
      maxScrollTop: 800,
      topPadding: 12,
      bottomPadding: 18,
    });
    // Aligns cardTop (260) cleanly to safeTop (80) => +180px
    expect(mobileTallDelta).toBe(180);

    // Already cleanly positioned -> 0 (zero unnecessary jump)
    const alreadyGood = computeReadingStartScrollDelta({
      cardTop: 128,
      cardBottom: 560,
      contextTop: 82,
      visibleTop: 68,
      visibleBottom: 800,
      currentScrollTop: 0,
      maxScrollTop: 500,
      topPadding: 12,
      bottomPadding: 18,
    });
    expect(alreadyGood).toBe(0);
  });

  it("uses smooth cubic easing, brisk responsive durations, and instant positioning for reduced motion", () => {
    expect(easeStudyScroll(0)).toBe(0);
    expect(easeStudyScroll(0.5)).toBeCloseTo(0.5, 5);
    expect(easeStudyScroll(1)).toBe(1);
    expect(easeStudyScroll(0.25)).toBeLessThan(0.25);
    expect(easeStudyScroll(0.75)).toBeGreaterThan(0.75);

    expect(computeStudyScrollDuration(0, false)).toBe(0);
    expect(computeStudyScrollDuration(2, false)).toBe(0);
    expect(computeStudyScrollDuration(200, false)).toBeGreaterThanOrEqual(240);
    expect(computeStudyScrollDuration(2000, false)).toBeLessThanOrEqual(480);
    // Respects reduced-motion strictly
    expect(computeStudyScrollDuration(450, true)).toBe(0);
  });

  it("gives section jumps more time the farther they travel", () => {
    expect(computeJumpScrollDuration(0)).toBe(0);
    expect(computeJumpScrollDuration(200)).toBe(500);
    expect(computeJumpScrollDuration(-4000)).toBe(computeJumpScrollDuration(4000));
    expect(computeJumpScrollDuration(4000)).toBeGreaterThan(
      computeJumpScrollDuration(1000)
    );
    expect(computeJumpScrollDuration(60000)).toBe(1200);
    expect(computeJumpScrollDuration(4000, true)).toBe(0);
  });
});

describe("Smart Auto-scroll preference persistence & legacy backup compatibility", () => {
  it("defaults Smart Auto-scroll to ON, persists per user, mirrors global toggle, and preserves legacy imports", () => {
    const store = new Map<string, string>();
    vi.stubGlobal("window", {
      localStorage: {
        get length() {
          return store.size;
        },
        clear: () => store.clear(),
        getItem: (k: string) => store.get(k) ?? null,
        key: (i: number) => Array.from(store.keys())[i] ?? null,
        removeItem: (k: string) => {
          store.delete(k);
        },
        setItem: (k: string, v: string) => {
          store.set(k, v);
        },
      },
      dispatchEvent: vi.fn(),
    });

    const userA = "11111111-1111-4111-8111-111111111111";
    const userB = "22222222-2222-4222-8222-222222222222";

    expect(DEFAULT_QUIZ_PREFERENCES.smartAutoScroll).toBe(true);
    expect(getQuizPreferences(userA).smartAutoScroll).toBe(true);
    expect(getGlobalSmartAutoScroll()).toBe(true);

    setQuizPreferences(userA, {
      ...DEFAULT_QUIZ_PREFERENCES,
      smartAutoScroll: false,
    });
    expect(getQuizPreferences(userA).smartAutoScroll).toBe(false);
    expect(getGlobalSmartAutoScroll()).toBe(false);
    // User B remains isolated with default ON
    expect(getQuizPreferences(userB).smartAutoScroll).toBe(true);

    // Export / import preserves Smart Auto-scroll setting
    const exported = JSON.stringify(exportLocalStudyData(userA));
    const imported = importLocalStudyData(userB, exported);
    expect(imported.ok).toBe(true);
    expect(getQuizPreferences(userB).smartAutoScroll).toBe(false);

    // Legacy backup missing `smartAutoScroll` validates and defaults safely to true
    const legacyObj = exportLocalStudyData(userA) as unknown as Record<string, unknown>;
    const legacyQuizPrefs = { ...(legacyObj.quizPreferences as Record<string, unknown>) };
    delete legacyQuizPrefs.smartAutoScroll;
    legacyObj.quizPreferences = legacyQuizPrefs;
    const legacyRes = importLocalStudyData(userA, JSON.stringify(legacyObj));
    expect(legacyRes.ok).toBe(true);
    expect(getQuizPreferences(userA).smartAutoScroll).toBe(true);
  });
});

describe("flashcard choices and explanations preferences", () => {
  it("are off by default, persist per account, and survive backups", () => {
    const store = new Map<string, string>();
    vi.stubGlobal("window", {
      localStorage: {
        getItem: (k: string) => store.get(k) ?? null,
        setItem: (k: string, v: string) => void store.set(k, v),
        removeItem: (k: string) => void store.delete(k),
      },
      dispatchEvent: vi.fn(),
    });
    const userA = "11111111-1111-4111-8111-111111111111";
    const userB = "22222222-2222-4222-8222-222222222222";

    expect(getQuizPreferences(userA).flashcardChoices).toBe(false);
    expect(getQuizPreferences(userA).flashcardExplanations).toBe(false);
    setQuizPreferences(userA, {
      ...DEFAULT_QUIZ_PREFERENCES,
      flashcardChoices: true,
      flashcardExplanations: true,
    });
    expect(getQuizPreferences(userA).flashcardChoices).toBe(true);
    expect(getQuizPreferences(userA).flashcardExplanations).toBe(true);
    expect(getQuizPreferences(userB).flashcardChoices).toBe(false);
    expect(getQuizPreferences(userB).flashcardExplanations).toBe(false);

    const backup = exportLocalStudyData(userA);
    expect(importLocalStudyData(userB, JSON.stringify(backup)).ok).toBe(true);
    expect(getQuizPreferences(userB).flashcardChoices).toBe(true);
    expect(getQuizPreferences(userB).flashcardExplanations).toBe(true);

    // Backups saved before this setting existed restore with it off
    const legacyPrefs: Partial<typeof backup.quizPreferences> = {
      ...backup.quizPreferences,
    };
    delete legacyPrefs.flashcardChoices;
    delete legacyPrefs.flashcardExplanations;
    const legacy = JSON.stringify({ ...backup, quizPreferences: legacyPrefs });
    expect(importLocalStudyData(userB, legacy).ok).toBe(true);
    expect(getQuizPreferences(userB).flashcardChoices).toBe(false);
    expect(getQuizPreferences(userB).flashcardExplanations).toBe(false);
  });
});

describe("System-wide Smart Auto-scroll integration & zero-egress verification", () => {
  const root = path.resolve(__dirname, "..");

  it("wires dynamic header/dock measurements and study surfaces without introducing network calls", () => {
    const engineSrc = fs.readFileSync(
      path.join(root, "lib/ui/smart-scroll.ts"),
      "utf8"
    );
    const headerSrc = fs.readFileSync(
      path.join(root, "components/layout/header.tsx"),
      "utf8"
    );
    const dockSrc = fs.readFileSync(
      path.join(root, "components/layout/floating-navigation-dock.tsx"),
      "utf8"
    );
    const flashcardSrc = fs.readFileSync(
      path.join(root, "components/flashcards/flashcard-studio.tsx"),
      "utf8"
    );
    const quizPlayerSrc = fs.readFileSync(
      path.join(root, "components/quiz/quiz-player.tsx"),
      "utf8"
    );
    const questionInputSrc = fs.readFileSync(
      path.join(root, "components/quiz/question-input.tsx"),
      "utf8"
    );
    const quizResultsSrc = fs.readFileSync(
      path.join(root, "components/quiz/quiz-results.tsx"),
      "utf8"
    );
    const memorizeSrc = fs.readFileSync(
      path.join(root, "components/memorize/memorize-studio.tsx"),
      "utf8"
    );
    const settingsSrc = fs.readFileSync(
      path.join(root, "app/(workspace)/settings/page.tsx"),
      "utf8"
    );

    // Live obstruction measurement attributes present on header & floating dock
    expect(headerSrc).toContain('data-folion-app-header="true"');
    expect(dockSrc).toContain('data-folion-floating-dock="true"');

    // Engine is 100% client-side, interruptible, container-aware, and zero-egress
    expect(engineSrc).toContain("visualViewport");
    expect(engineSrc).toContain("findVerticalScrollContainer");
    expect(engineSrc).toContain("prefersReducedMotion");
    expect(engineSrc).not.toContain("fetch(");
    expect(engineSrc).not.toContain("supabase");

    // All 4 study workflows + results + settings are wired cleanly
    expect(flashcardSrc).toContain("useSmartAutoScroll");
    expect(flashcardSrc).toContain("ratingBarRef");
    expect(flashcardSrc).toContain("scrollToReadingStart");

    expect(quizPlayerSrc).toContain("useSmartAutoScroll");
    expect(quizPlayerSrc).toContain("useVirtualKeyboardScroll");
    expect(quizPlayerSrc).toContain("bringPairIntoView");
    expect(questionInputSrc).toContain("scrollElementIntoViewSmart");
    expect(quizResultsSrc).toContain("useSmartAutoScroll");

    expect(memorizeSrc).toContain("useSmartAutoScroll");
    expect(memorizeSrc).toContain("useVirtualKeyboardScroll");
    expect(memorizeSrc).not.toContain("e.currentTarget.scrollIntoView");

    expect(settingsSrc).toContain("Smart auto-scroll");
    expect(settingsSrc).toContain("smartAutoScroll");
  });

  it("prevents mobile soft-keyboard scroll flicker and tucks the Floating Dock reliably on Android adjustResize", () => {
    const engineSrc = fs.readFileSync(
      path.join(root, "lib/ui/smart-scroll.ts"),
      "utf8"
    );
    const hookSrc = fs.readFileSync(
      path.join(root, "hooks/use-smart-scroll.ts"),
      "utf8"
    );
    const dockSrc = fs.readFileSync(
      path.join(root, "components/layout/floating-navigation-dock.tsx"),
      "utf8"
    );
    const globalsCss = fs.readFileSync(
      path.join(root, "app/globals.css"),
      "utf8"
    );

    // Focused input visibility uses fixed post-settle destination (no mid-flight oscillation)
    expect(engineSrc).toContain("trackLiveBounds: false");
    // Virtual keyboard hook debounces resize bursts and listens to both visualViewport and window resize
    expect(hookSrc).toContain("resizeSettleTimer");
    expect(hookSrc).toContain('window.addEventListener("resize", handleViewportResize)');
    expect(hookSrc).toContain('root.addEventListener("focusout", handleFocusOut)');
    // Floating dock tracks baseline viewport height so Android adjustResize reliably hides the dock
    expect(dockSrc).toContain("baselineHeight");
    expect(dockSrc).toContain('window.addEventListener("resize", handleResize)');
    expect(dockSrc).toContain("wasShrunkByKeyboard");
    // Native browser focus-into-view respects header & keyboard breathing room
    expect(globalsCss).toContain("scroll-margin-top: 84px;");
    expect(globalsCss).toContain("scroll-margin-bottom: 32px;");
  });
});
