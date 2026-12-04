import { afterEach, describe, expect, it, vi } from "vitest";
import {
  buildSelectionKey,
  clearSelectionDismissed,
  createSelectionDismissGuard,
  dismissAllFloatingLayers,
  getActiveFloatingLayerCount,
  hasChildFloatingLayer,
  isEventTargetInsideElements,
  isTopmostFloatingLayer,
  markSelectionDismissed,
  notifyFloatingLayerOpened,
  registerFloatingLayer,
  resetFloatingLayersForTesting,
  shouldSuppressSelectionReopen,
} from "@/lib/ui/floating-dismiss";
import { MOTION_DURATIONS } from "@/lib/ui/motion";

afterEach(() => {
  resetFloatingLayersForTesting();
});

describe("centralized floating layer dismissal coordinator", () => {
  it("dismisses conflicting open menus when a new floating layer opens", () => {
    const dismissSelectionToolbar = vi.fn();
    const dismissHighlightPicker = vi.fn();

    const unsub1 = registerFloatingLayer({
      id: "selection-toolbar",
      onDismiss: dismissSelectionToolbar,
    });
    const unsub2 = registerFloatingLayer({
      id: "highlight-picker",
      onDismiss: dismissHighlightPicker,
    });

    expect(getActiveFloatingLayerCount()).toBe(2);

    // Opening a third floating menu (e.g. GlobalSearch or Radix DropdownMenu) closes both
    notifyFloatingLayerOpened("global-search");

    expect(dismissSelectionToolbar).toHaveBeenCalledTimes(1);
    expect(dismissSelectionToolbar).toHaveBeenCalledWith("conflict");
    expect(dismissHighlightPicker).toHaveBeenCalledTimes(1);
    expect(dismissHighlightPicker).toHaveBeenCalledWith("conflict");

    unsub1();
    unsub2();
    // Safe idempotent double-unregister
    unsub1();
    expect(getActiveFloatingLayerCount()).toBe(0);
  });

  it("preserves ancestor popovers when a nested child popover opens while closing unrelated siblings", () => {
    const dismissParentToolbar = vi.fn();
    const dismissChildMoreDrawer = vi.fn();
    const dismissUnrelatedSearch = vi.fn();

    registerFloatingLayer({
      id: "selection-toolbar",
      onDismiss: dismissParentToolbar,
    });
    registerFloatingLayer({
      id: "selection-more-drawer",
      parentId: "selection-toolbar",
      onDismiss: dismissChildMoreDrawer,
    });
    registerFloatingLayer({
      id: "global-search",
      onDismiss: dismissUnrelatedSearch,
    });

    // Opening a nested color picker inside More Drawer keeps both ancestors open
    notifyFloatingLayerOpened("color-sub-panel", "selection-more-drawer");

    expect(dismissParentToolbar).not.toHaveBeenCalled();
    expect(dismissChildMoreDrawer).not.toHaveBeenCalled();
    expect(dismissUnrelatedSearch).toHaveBeenCalledTimes(1);
    expect(dismissUnrelatedSearch).toHaveBeenCalledWith("conflict");
  });

  it("dismisses all active floating layers on route navigation without leaks", () => {
    const dismissA = vi.fn();
    const dismissB = vi.fn();

    registerFloatingLayer({ id: "dock-more", onDismiss: dismissA });
    registerFloatingLayer({ id: "inline-popover", onDismiss: dismissB });

    dismissAllFloatingLayers("route-change");

    expect(dismissA).toHaveBeenCalledWith("route-change");
    expect(dismissB).toHaveBeenCalledWith("route-change");
  });

  it("tracks LIFO topmost layer and active parent-child hierarchy for nested Escape & outside-tap dismissal", () => {
    expect(isTopmostFloatingLayer("any")).toBe(true);

    const unsubParent = registerFloatingLayer({
      id: "parent-toolbar",
      onDismiss: vi.fn(),
    });
    expect(isTopmostFloatingLayer("parent-toolbar")).toBe(true);
    expect(hasChildFloatingLayer("parent-toolbar")).toBe(false);

    const unsubChild = registerFloatingLayer({
      id: "child-popover",
      parentId: "parent-toolbar",
      onDismiss: vi.fn(),
    });
    expect(isTopmostFloatingLayer("parent-toolbar")).toBe(false);
    expect(isTopmostFloatingLayer("child-popover")).toBe(true);
    expect(hasChildFloatingLayer("parent-toolbar")).toBe(true);
    expect(hasChildFloatingLayer("child-popover")).toBe(false);

    const unsubGrandchild = registerFloatingLayer({
      id: "grandchild-color",
      parentId: "child-popover",
      onDismiss: vi.fn(),
    });
    expect(isTopmostFloatingLayer("grandchild-color")).toBe(true);
    expect(isTopmostFloatingLayer("child-popover")).toBe(false);
    expect(hasChildFloatingLayer("parent-toolbar")).toBe(true);
    expect(hasChildFloatingLayer("child-popover")).toBe(true);

    // Closing grandchild restores child as topmost; parent still has child
    unsubGrandchild();
    expect(isTopmostFloatingLayer("child-popover")).toBe(true);
    expect(hasChildFloatingLayer("child-popover")).toBe(false);
    expect(hasChildFloatingLayer("parent-toolbar")).toBe(true);

    // Closing child restores parent as topmost with no active children
    unsubChild();
    expect(isTopmostFloatingLayer("parent-toolbar")).toBe(true);
    expect(hasChildFloatingLayer("parent-toolbar")).toBe(false);

    unsubParent();
    expect(getActiveFloatingLayerCount()).toBe(0);
  });
});

describe("pointer & focus target containment detection", () => {
  it("recognizes targets inside allowed elements via composedPath without false dismissals", () => {
    const toolbarEl = {} as HTMLElement;
    const swatchEl = {} as HTMLElement;
    const outsideEl = {} as HTMLElement;

    const insideEvent = {
      target: swatchEl,
      composedPath: () => [swatchEl, toolbarEl],
    };
    const outsideEvent = {
      target: outsideEl,
      composedPath: () => [outsideEl],
    };

    expect(isEventTargetInsideElements(insideEvent, [toolbarEl])).toBe(true);
    expect(isEventTargetInsideElements(outsideEvent, [toolbarEl])).toBe(false);
    expect(isEventTargetInsideElements({ target: null }, [toolbarEl])).toBe(false);

    // Respects ignoreSelectors (e.g., modal dialogs launched from inside a popover)
    const dialogEl = {
      matches: (sel: string) => sel === '[role="dialog"]',
    } as unknown as HTMLElement;
    expect(
      isEventTargetInsideElements(
        { target: dialogEl, composedPath: () => [dialogEl] },
        [toolbarEl],
        ['[role="dialog"]']
      )
    ).toBe(true);
  });
});

describe("selection dismissal guard (prevents unexpected reopening)", () => {
  it("suppresses reopening for the exact dismissed range until selection collapses or changes", () => {
    const guard = createSelectionDismissGuard();
    const initialKey = buildSelectionKey(10, 24);
    expect(initialKey).toBe("10:24");

    // Initially allowed to open
    expect(shouldSuppressSelectionReopen(guard, initialKey)).toBe(false);

    // User taps outside or presses Escape -> latch current range
    markSelectionDismissed(guard, initialKey);
    expect(shouldSuppressSelectionReopen(guard, initialKey)).toBe(true);

    // Even if reversed selection order produces the same span, still suppressed
    expect(shouldSuppressSelectionReopen(guard, buildSelectionKey(24, 10))).toBe(
      true
    );

    // User drags a selection handle to extend the range -> immediately re-enabled
    const extendedKey = buildSelectionKey(10, 30);
    expect(shouldSuppressSelectionReopen(guard, extendedKey)).toBe(false);
    expect(guard.dismissedKey).toBeNull();

    // Latch again, then collapse selection -> clears latch so re-selecting same word later works
    markSelectionDismissed(guard, extendedKey);
    expect(shouldSuppressSelectionReopen(guard, extendedKey)).toBe(true);
    expect(shouldSuppressSelectionReopen(guard, buildSelectionKey(10, 10))).toBe(
      false
    );
    expect(shouldSuppressSelectionReopen(guard, extendedKey)).toBe(false);

    // Explicit clear helper works cleanly
    markSelectionDismissed(guard, "5:12");
    clearSelectionDismissed(guard);
    expect(shouldSuppressSelectionReopen(guard, "5:12")).toBe(false);
  });

  it("keeps floating dismissal animation duration in the crisp 120-180ms range and performs zero network calls", () => {
    expect(MOTION_DURATIONS.dismissMs).toBeGreaterThanOrEqual(120);
    expect(MOTION_DURATIONS.dismissMs).toBeLessThanOrEqual(180);

    const fetchSpy = vi.spyOn(globalThis, "fetch");
    try {
      const guard = createSelectionDismissGuard();
      markSelectionDismissed(guard, buildSelectionKey(2, 8));
      shouldSuppressSelectionReopen(guard, buildSelectionKey(2, 8));
      const unsub = registerFloatingLayer({ id: "t", onDismiss: () => {} });
      notifyFloatingLayerOpened("other");
      unsub();
      expect(fetchSpy).not.toHaveBeenCalled();
    } finally {
      fetchSpy.mockRestore();
    }
  });
});
