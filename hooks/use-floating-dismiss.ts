"use client";

import * as React from "react";
import { usePathname } from "next/navigation";
import {
  hasChildFloatingLayer,
  isEventTargetInsideElements,
  isTopmostFloatingLayer,
  notifyFloatingLayerOpened,
  registerFloatingLayer,
  type FloatingDismissReason,
} from "@/lib/ui/floating-dismiss";
import { MOTION_DURATIONS, prefersReducedMotion } from "@/lib/ui/motion";

export interface UseFloatingDismissOptions {
  /** Whether the floating surface is currently open and eligible for dismissal */
  open: boolean;
  /** Callback invoked when the floating surface should dismiss */
  onDismiss: (reason: FloatingDismissReason) => void;
  /** Elements considered "inside" the floating UI (popover panel, trigger button, etc.) */
  refs: ReadonlyArray<React.RefObject<HTMLElement | null>>;
  /** Optional direct DOM nodes (e.g. ProseMirror editor.view.dom) considered inside */
  additionalElements?: ReadonlyArray<HTMLElement | null | undefined>;
  /** Optional CSS selectors whose targets should NOT trigger outside dismissal */
  ignoreSelectors?: readonly string[];
  /** Optional stable layer identifier (defaults to React.useId()) */
  layerId?: string;
  /** Parent floating layer ID for nested popovers that shouldn't dismiss their parent */
  parentLayerId?: string;
  /** Dismiss when tapping/clicking outside refs (default: true) */
  dismissOnOutsidePointer?: boolean;
  /** Dismiss when pressing Escape (default: true) */
  dismissOnEscape?: boolean;
  /** Stop Escape key propagation when handled so parent dialogs stay open (default: true) */
  stopEscapePropagation?: boolean;
  /** Dismiss when focus moves outside refs to another interactive control (default: true) */
  dismissOnFocusOutside?: boolean;
  /** Dismiss automatically when another non-child floating layer opens (default: true) */
  dismissOnConflict?: boolean;
  /** Dismiss automatically on route pathname change (default: true) */
  dismissOnRouteChange?: boolean;
  /** Optional master switch to temporarily suspend listeners (default: true) */
  enabled?: boolean;
}

/**
 * Centralized dismissal hook for contextual floating toolbars, formatting popovers,
 * color pickers, search dropdowns, and navigation menus.
 *
 * Uses capture-phase pointer/focus/keyboard listeners attached ONLY while open,
 * preventing duplicate listeners, event-propagation bypasses, stale state,
 * and memory leaks.
 */
export function useFloatingDismiss({
  open,
  onDismiss,
  refs,
  additionalElements,
  ignoreSelectors,
  layerId: explicitLayerId,
  parentLayerId,
  dismissOnOutsidePointer = true,
  dismissOnEscape = true,
  stopEscapePropagation = true,
  dismissOnFocusOutside = true,
  dismissOnConflict = true,
  dismissOnRouteChange = true,
  enabled = true,
}: UseFloatingDismissOptions): string {
  const autoId = React.useId();
  const layerId = explicitLayerId ?? autoId;
  const pathname = usePathname();

  const onDismissRef = React.useRef(onDismiss);
  const refsRef = React.useRef(refs);
  const additionalRef = React.useRef(additionalElements);
  const ignoreSelectorsRef = React.useRef(ignoreSelectors);
  const openedPathnameRef = React.useRef(pathname);

  React.useEffect(() => {
    onDismissRef.current = onDismiss;
  }, [onDismiss]);

  React.useEffect(() => {
    refsRef.current = refs;
    additionalRef.current = additionalElements;
    ignoreSelectorsRef.current = ignoreSelectors;
  }, [refs, additionalElements, ignoreSelectors]);

  const active = open && enabled;

  // Register in the centralized floating-layer bus & notify conflicting layers on open
  React.useEffect(() => {
    if (!active) return;

    openedPathnameRef.current = pathname;

    if (dismissOnConflict) {
      notifyFloatingLayerOpened(layerId, parentLayerId);
    }

    const unregister = registerFloatingLayer({
      id: layerId,
      parentId: parentLayerId,
      onDismiss: (reason) => {
        if (reason === "conflict" && !dismissOnConflict) return;
        onDismissRef.current(reason);
      },
    });

    return unregister;
    // Intentionally exclude `pathname` so route change is handled cleanly in its own effect
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [active, layerId, parentLayerId, dismissOnConflict]);

  // Dismiss automatically when navigating away to a new route
  React.useEffect(() => {
    if (!active || !dismissOnRouteChange) return;
    if (pathname !== openedPathnameRef.current) {
      openedPathnameRef.current = pathname;
      onDismissRef.current("route-change");
    }
  }, [active, dismissOnRouteChange, pathname]);

  // Capture-phase outside pointer/touch, Escape key, and focus-outside listeners
  React.useEffect(() => {
    if (!active || typeof document === "undefined") return;

    const collectAllowedElements = (): HTMLElement[] => {
      const list: HTMLElement[] = [];
      for (const ref of refsRef.current) {
        if (ref.current) list.push(ref.current);
      }
      if (additionalRef.current) {
        for (const el of additionalRef.current) {
          if (el) list.push(el);
        }
      }
      return list;
    };

    const handleOutsidePointer = (event: Event) => {
      // Yield to any active nested child floating layer first
      if (hasChildFloatingLayer(layerId)) {
        return;
      }
      const pointerEvent = event as PointerEvent | MouseEvent | TouchEvent;
      // Ignore non-primary mouse buttons (e.g. context menu right-click) only if mouse
      if (
        "pointerType" in pointerEvent &&
        pointerEvent.pointerType === "mouse" &&
        pointerEvent.button !== 0
      ) {
        return;
      }
      if (
        isEventTargetInsideElements(
          pointerEvent,
          collectAllowedElements(),
          ignoreSelectorsRef.current
        )
      ) {
        return;
      }
      onDismissRef.current("outside-pointer");
    };

    const handleFocusIn = (event: FocusEvent) => {
      if (hasChildFloatingLayer(layerId)) {
        return;
      }
      const target = event.target as HTMLElement | null;
      if (!target || target === document.body || target === document.documentElement) {
        return;
      }
      // Ignore focus landing on a dialog shell itself (e.g. Radix FocusScope after mobile keyboard dismissal)
      if (
        target.getAttribute("role") === "dialog" ||
        target.getAttribute("role") === "alertdialog"
      ) {
        return;
      }
      if (
        isEventTargetInsideElements(
          event,
          collectAllowedElements(),
          ignoreSelectorsRef.current
        )
      ) {
        return;
      }
      onDismissRef.current("focus-outside");
    };

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      // LIFO: only the topmost active floating layer consumes Escape
      if (!isTopmostFloatingLayer(layerId)) return;
      // Yield Escape to an open modal AlertDialog (e.g., discard/delete confirmation) above this surface
      const openAlertDialog = document.querySelector<HTMLElement>(
        '[role="alertdialog"][data-state="open"]'
      );
      if (openAlertDialog) {
        const allowed = collectAllowedElements();
        const alertIsInsideLayer = allowed.some(
          (el) => el === openAlertDialog || el.contains(openAlertDialog)
        );
        if (!alertIsInsideLayer) {
          return;
        }
      }
      if (stopEscapePropagation) {
        event.preventDefault();
        event.stopPropagation();
        event.stopImmediatePropagation();
      }
      onDismissRef.current("escape");
    };

    const supportsPointer =
      typeof window !== "undefined" && "PointerEvent" in window;

    if (dismissOnOutsidePointer) {
      if (supportsPointer) {
        document.addEventListener("pointerdown", handleOutsidePointer, true);
      } else {
        document.addEventListener("mousedown", handleOutsidePointer, true);
        document.addEventListener("touchstart", handleOutsidePointer, true);
      }
    }

    if (dismissOnFocusOutside) {
      document.addEventListener("focusin", handleFocusIn, true);
    }

    if (dismissOnEscape) {
      document.addEventListener("keydown", handleKeyDown, true);
    }

    return () => {
      if (dismissOnOutsidePointer) {
        if (supportsPointer) {
          document.removeEventListener("pointerdown", handleOutsidePointer, true);
        } else {
          document.removeEventListener("mousedown", handleOutsidePointer, true);
          document.removeEventListener("touchstart", handleOutsidePointer, true);
        }
      }
      if (dismissOnFocusOutside) {
        document.removeEventListener("focusin", handleFocusIn, true);
      }
      if (dismissOnEscape) {
        document.removeEventListener("keydown", handleKeyDown, true);
      }
    };
  }, [
    active,
    layerId,
    dismissOnOutsidePointer,
    dismissOnEscape,
    stopEscapePropagation,
    dismissOnFocusOutside,
  ]);

  return layerId;
}

export interface AnimatedPresenceState {
  mounted: boolean;
  state: "open" | "closed";
}

/**
 * Lightweight presence hook that keeps a closing floating UI mounted for a
 * crisp exit transition (120–180ms) before unmounting cleanly, and respects
 * `prefers-reduced-motion` + rapid open/close toggles without flicker.
 */
export function useAnimatedPresence(
  open: boolean,
  exitDurationMs: number = MOTION_DURATIONS.dismissMs
): AnimatedPresenceState {
  const [prevOpen, setPrevOpen] = React.useState(open);
  const [exiting, setExiting] = React.useState(false);

  if (open !== prevOpen) {
    setPrevOpen(open);
    if (open) {
      if (exiting) setExiting(false);
    } else if (!prefersReducedMotion() && exitDurationMs > 0) {
      setExiting(true);
    }
  }

  React.useEffect(() => {
    if (!exiting) return;
    const timer = window.setTimeout(() => {
      setExiting(false);
    }, exitDurationMs);

    return () => {
      window.clearTimeout(timer);
    };
  }, [exiting, exitDurationMs]);

  return {
    mounted: open || exiting,
    state: open ? "open" : "closed",
  };
}

/**
 * Retains the last non-null snapshot while `mounted` remains true so a closing
 * floating toolbar or popover stays anchored at its exact last coordinates during
 * its exit transition, then clears its reference immediately upon unmount.
 */
export function useRetainedValue<T>(
  value: T | null,
  mounted: boolean
): T | null {
  const [retained, setRetained] = React.useState<T | null>(value);

  if (value !== null && value !== retained) {
    setRetained(value);
  } else if (!mounted && retained !== null) {
    setRetained(null);
  }

  return value ?? (mounted ? retained : null);
}
