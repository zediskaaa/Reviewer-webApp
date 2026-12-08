import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import {
  computeSheetDragOffset,
  computeSheetOverlayOpacity,
  shouldDismissSheetOnRelease,
} from "@/hooks/use-sheet-drag-dismiss";

describe("Bottom-sheet drag-to-dismiss physics & thresholds", () => {
  it("tracks downward pulls 1:1 and applies bounded rubber-band resistance upward", () => {
    expect(computeSheetDragOffset(0)).toBe(0);
    expect(computeSheetDragOffset(85)).toBe(85);
    expect(computeSheetDragOffset(240)).toBe(240);

    // Upward over-pull is gently damped and capped at -18px
    const gentleUp = computeSheetDragOffset(-16);
    expect(gentleUp).toBeLessThan(0);
    expect(gentleUp).toBeGreaterThan(-16);
    expect(computeSheetDragOffset(-500)).toBe(-18);
  });

  it("fades backdrop overlay opacity smoothly as the sheet is pulled down", () => {
    expect(computeSheetOverlayOpacity(0, 400)).toBe(1);
    expect(computeSheetOverlayOpacity(-10, 400)).toBe(1);

    const mid = computeSheetOverlayOpacity(180, 400);
    expect(mid).toBeLessThan(1);
    expect(mid).toBeGreaterThan(0.12);

    // Never drops below minimum floor during active drag
    expect(computeSheetOverlayOpacity(900, 400)).toBe(0.12);
  });

  it("dismisses when pulled past distance threshold or flicked downward quickly, and snaps back otherwise", () => {
    // Tall sheet (500px): threshold = min(120, max(72, 120)) = 120px
    expect(
      shouldDismissSheetOnRelease({ offsetY: 120, velocityY: 0.1, sheetHeight: 500 })
    ).toBe(true);
    expect(
      shouldDismissSheetOnRelease({ offsetY: 60, velocityY: 0.1, sheetHeight: 500 })
    ).toBe(false);

    // Compact sheet (260px): threshold = max(72, 62.4) = 72px
    expect(
      shouldDismissSheetOnRelease({ offsetY: 75, velocityY: 0.05, sheetHeight: 260 })
    ).toBe(true);

    // Quick deliberate downward flick dismisses even at shorter pull (>= 36px, >= 0.55 px/ms)
    expect(
      shouldDismissSheetOnRelease({ offsetY: 42, velocityY: 0.72, sheetHeight: 500 })
    ).toBe(true);

    // Tiny accidental nudge with high velocity still snaps back (< 36px)
    expect(
      shouldDismissSheetOnRelease({ offsetY: 18, velocityY: 1.2, sheetHeight: 500 })
    ).toBe(false);

    // Upward pull never dismisses
    expect(
      shouldDismissSheetOnRelease({ offsetY: -12, velocityY: -0.9, sheetHeight: 500 })
    ).toBe(false);
  });

  it("wires drag-to-dismiss cleanly into AdaptiveSheet, AdaptiveMultiSelect, and CSS animation overrides", () => {
    const root = process.cwd();
    const adaptiveSheetSrc = fs.readFileSync(
      path.join(root, "components/ui/adaptive-sheet.tsx"),
      "utf8"
    );
    const multiSelectSrc = fs.readFileSync(
      path.join(root, "components/ui/adaptive-multi-select.tsx"),
      "utf8"
    );
    const globalsCss = fs.readFileSync(
      path.join(root, "app/globals.css"),
      "utf8"
    );

    for (const src of [adaptiveSheetSrc, multiSelectSrc]) {
      expect(src).toContain("useSheetDragDismiss");
      expect(src).toContain('data-sheet-handle="true"');
      expect(src).toContain("touch-none");
      expect(src).toContain("ref={sheetRef}");
      expect(src).toContain("ref={overlayRef}");
    }

    expect(globalsCss).toContain('.folio-adaptive-sheet[data-sheet-gesture="dragging"]');
    expect(globalsCss).toContain("animation: none !important;");
  });
});
