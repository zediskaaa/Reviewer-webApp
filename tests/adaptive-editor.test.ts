import { describe, expect, it } from "vitest";
import {
  computeMobileToolbarBottomOffset,
  computeMobileViewportState,
  shouldFocusEditorOnToolbarAction,
  shouldShowUndoInPrimaryToolbar,
} from "@/hooks/use-mobile-viewport";
import {
  EMPTY_RICH_TEXT_DOC,
  HIGHLIGHT_PRESETS,
  TEXT_COLOR_PRESETS,
  isRichTextDocEmpty,
  plainTextToRichTextDoc,
} from "@/lib/rich-text/schema";

describe("responsive mobile viewport & virtual keyboard positioning", () => {
  it("classifies standard mobile widths (320, 360, 375, 390, 430) and desktop correctly", () => {
    for (const width of [320, 360, 375, 390, 430]) {
      const state = computeMobileViewportState(width, 844, {
        width,
        height: 844,
        offsetTop: 0,
      });
      expect(state.isMobile).toBe(true);
      expect(state.viewportWidth).toBe(width);
      expect(state.keyboardInset).toBe(0);
      expect(state.isKeyboardOpen).toBe(false);
    }

    const tablet = computeMobileViewportState(768, 1024, {
      width: 768,
      height: 1024,
      offsetTop: 0,
    });
    expect(tablet.isMobile).toBe(false);

    const desktop = computeMobileViewportState(1280, 800, null);
    expect(desktop.isMobile).toBe(false);
    expect(desktop.keyboardInset).toBe(0);
  });

  it("computes mobile virtual keyboard inset accurately via Visual Viewport API", () => {
    // iPhone 390x844 with 302px virtual keyboard open
    const iosKeyboard = computeMobileViewportState(390, 844, {
      width: 390,
      height: 542,
      offsetTop: 0,
    });
    expect(iosKeyboard.isMobile).toBe(true);
    expect(iosKeyboard.keyboardInset).toBe(302);
    expect(iosKeyboard.isKeyboardOpen).toBe(true);

    // Small browser URL bar shrink (32px) must NOT be treated as a keyboard
    const urlBarJitter = computeMobileViewportState(390, 844, {
      width: 390,
      height: 812,
      offsetTop: 0,
    });
    expect(urlBarJitter.keyboardInset).toBe(0);
    expect(urlBarJitter.isKeyboardOpen).toBe(false);
  });

  it("provides safe fallback when VisualViewport is unavailable and adapts across orientations", () => {
    const fallback = computeMobileViewportState(375, 667, undefined);
    expect(fallback).toEqual({
      isMobile: true,
      viewportWidth: 375,
      keyboardInset: 0,
      isKeyboardOpen: false,
    });

    // Landscape phone (844x390 -> switches out of narrow portrait mobile toolbar)
    const landscape = computeMobileViewportState(844, 390, {
      width: 844,
      height: 390,
      offsetTop: 0,
    });
    expect(landscape.isMobile).toBe(false);
    expect(landscape.keyboardInset).toBe(0);
  });

  it("moves Undo into overflow on 320px viewports to keep touch targets roomy without overflow", () => {
    expect(shouldShowUndoInPrimaryToolbar(320)).toBe(false);
    expect(shouldShowUndoInPrimaryToolbar(360)).toBe(true);
    expect(shouldShowUndoInPrimaryToolbar(375)).toBe(true);
    expect(shouldShowUndoInPrimaryToolbar(390)).toBe(true);
    expect(shouldShowUndoInPrimaryToolbar(430)).toBe(true);
  });

  it("suppresses editor focus and docks toolbar at bottom (0px) when mobile More Formatting sheet is open", () => {
    // While mobile More Formatting is open, formatting commands must NOT re-focus contenteditable
    expect(shouldFocusEditorOnToolbarAction(true, true)).toBe(false);
    // When More Formatting is closed on mobile (normal typing) or on desktop, preserve focus
    expect(shouldFocusEditorOnToolbarAction(true, false)).toBe(true);
    expect(shouldFocusEditorOnToolbarAction(false, true)).toBe(true);
    expect(shouldFocusEditorOnToolbarAction(false, false)).toBe(true);

    // Toolbar sits above keyboard when More Formatting is closed, and anchors at 0px when open
    expect(computeMobileToolbarBottomOffset(302, false)).toBe(302);
    expect(computeMobileToolbarBottomOffset(302, true)).toBe(0);
    expect(computeMobileToolbarBottomOffset(0, true)).toBe(0);
  });
});

describe("editor progressive disclosure & color preset completeness", () => {
  it("provides all 6 required highlight presets and accessible text colors", () => {
    expect(Object.keys(HIGHLIGHT_PRESETS)).toEqual([
      "yellow",
      "green",
      "blue",
      "pink",
      "purple",
      "orange",
    ]);
    expect(TEXT_COLOR_PRESETS.length).toBeGreaterThanOrEqual(6);
  });

  it("accurately detects non-empty optional rich-text fields for collapsed badges", () => {
    expect(isRichTextDocEmpty(EMPTY_RICH_TEXT_DOC)).toBe(true);
    expect(isRichTextDocEmpty(plainTextToRichTextDoc("   "))).toBe(true);
    expect(
      isRichTextDocEmpty(plainTextToRichTextDoc("Remember: Babesia is tick-borne"))
    ).toBe(false);
    expect(
      isRichTextDocEmpty({
        type: "doc",
        content: [
          {
            type: "studyImage",
            attrs: {
              imageId: "11111111-2222-4333-8444-555555555555",
              widthPercent: 100,
              align: "center",
            },
          },
        ],
      })
    ).toBe(false);
  });
});
