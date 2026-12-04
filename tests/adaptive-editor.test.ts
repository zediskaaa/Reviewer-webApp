import { describe, expect, it } from "vitest";
import {
  computeAdaptiveEditorDialogStyle,
  computeAdaptivePanelMaxHeight,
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

describe("responsive mobile, tablet & iPad viewport & virtual keyboard positioning", () => {
  it("classifies standard mobile widths, tablets/iPads, and desktop correctly", () => {
    for (const width of [320, 360, 375, 390, 430]) {
      const state = computeMobileViewportState(width, 844, {
        width,
        height: 844,
        offsetTop: 0,
      });
      expect(state.isMobile).toBe(true);
      expect(state.isCompactViewport).toBe(true);
      expect(state.viewportWidth).toBe(width);
      expect(state.viewportHeight).toBe(844);
      expect(state.viewportOffsetTop).toBe(0);
      expect(state.keyboardInset).toBe(0);
      expect(state.isKeyboardOpen).toBe(false);
    }

    // Portrait iPad / tablet (768x1024 and 834x1194) -> compact adaptive editor mode
    const ipadPortrait = computeMobileViewportState(768, 1024, {
      width: 768,
      height: 1024,
      offsetTop: 0,
    });
    expect(ipadPortrait.isMobile).toBe(false);
    expect(ipadPortrait.isCompactViewport).toBe(true);

    // Landscape iPad Pro (1180x820) with virtual keyboard open -> activates compact adaptive mode
    const ipadLandscapeKeyboard = computeMobileViewportState(1180, 820, {
      width: 1180,
      height: 460,
      offsetTop: 0,
      scale: 1,
    });
    expect(ipadLandscapeKeyboard.isMobile).toBe(false);
    expect(ipadLandscapeKeyboard.isKeyboardOpen).toBe(true);
    expect(ipadLandscapeKeyboard.isCompactViewport).toBe(true);
    expect(ipadLandscapeKeyboard.keyboardInset).toBe(360);

    // Desktop without keyboard -> desktop layout preserved
    const desktop = computeMobileViewportState(1280, 800, null);
    expect(desktop.isMobile).toBe(false);
    expect(desktop.isCompactViewport).toBe(false);
    expect(desktop.keyboardInset).toBe(0);

    // Desktop pinch-zoom (scale > 1.05) must NOT masquerade as a soft keyboard
    const desktopZoomed = computeMobileViewportState(1280, 800, {
      width: 1280,
      height: 500,
      offsetTop: 0,
      scale: 1.5,
    });
    expect(desktopZoomed.isKeyboardOpen).toBe(false);
    expect(desktopZoomed.isCompactViewport).toBe(false);
  });

  it("computes virtual keyboard inset & iOS Safari visualViewport offsetTop accurately", () => {
    // iPhone 390x844 with 302px virtual keyboard open and 24px Safari visual viewport scroll offset
    const iosKeyboard = computeMobileViewportState(390, 844, {
      width: 390,
      height: 518,
      offsetTop: 24,
    });
    expect(iosKeyboard.isMobile).toBe(true);
    expect(iosKeyboard.isCompactViewport).toBe(true);
    expect(iosKeyboard.viewportHeight).toBe(518);
    expect(iosKeyboard.viewportOffsetTop).toBe(24);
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
      isCompactViewport: true,
      viewportWidth: 375,
      viewportHeight: 667,
      viewportOffsetTop: 0,
      keyboardInset: 0,
      isKeyboardOpen: false,
    });

    // Landscape phone (844x390 -> still uses compact adaptive editor layout!)
    const landscape = computeMobileViewportState(844, 390, {
      width: 844,
      height: 390,
      offsetTop: 0,
    });
    expect(landscape.isMobile).toBe(false);
    expect(landscape.isCompactViewport).toBe(true);
    expect(landscape.viewportHeight).toBe(390);
    expect(landscape.keyboardInset).toBe(0);
  });

  it("dynamically clamps More Formatting panel height & locks dialog style to visual viewport", () => {
    // Landscape phone (390px tall): guarantees unobstructed writing area above panel
    const landscapeMax = computeAdaptivePanelMaxHeight(390);
    expect(landscapeMax).toBeGreaterThanOrEqual(120);
    expect(landscapeMax).toBeLessThanOrEqual(180);

    // Standard portrait phone (844px tall): fits compact 4-col grid + swatches comfortably
    const portraitMax = computeAdaptivePanelMaxHeight(844);
    expect(portraitMax).toBeGreaterThanOrEqual(260);
    expect(portraitMax).toBeLessThanOrEqual(320);

    // Visual-viewport dialog style applies ONLY when compact adaptive writing is active
    const activeStyle = computeAdaptiveEditorDialogStyle(
      { isCompactViewport: true, viewportHeight: 518, viewportOffsetTop: 24 },
      true
    );
    expect(activeStyle).toEqual({
      top: "24px",
      height: "518px",
      maxHeight: "518px",
    });

    expect(
      computeAdaptiveEditorDialogStyle(
        { isCompactViewport: true, viewportHeight: 844, viewportOffsetTop: 0 },
        false
      )
    ).toBeUndefined();
    expect(
      computeAdaptiveEditorDialogStyle(
        { isCompactViewport: false, viewportHeight: 900, viewportOffsetTop: 0 },
        true
      )
    ).toBeUndefined();
  });

  it("moves Undo into overflow on 320px viewports to keep touch targets roomy without overflow", () => {
    expect(shouldShowUndoInPrimaryToolbar(320)).toBe(false);
    expect(shouldShowUndoInPrimaryToolbar(360)).toBe(true);
    expect(shouldShowUndoInPrimaryToolbar(375)).toBe(true);
    expect(shouldShowUndoInPrimaryToolbar(390)).toBe(true);
    expect(shouldShowUndoInPrimaryToolbar(430)).toBe(true);
  });

  it("suppresses editor focus and docks toolbar at bottom (0px) when mobile More Formatting sheet is open", () => {
    // While compact More Formatting is open, formatting commands must NOT re-focus contenteditable
    expect(shouldFocusEditorOnToolbarAction(true, true)).toBe(false);
    // When More Formatting is closed on compact devices (normal typing) or on desktop, preserve focus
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
