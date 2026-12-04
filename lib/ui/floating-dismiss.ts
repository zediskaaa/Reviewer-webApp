/**
 * Centralized client-side floating UI dismissal & layer-coordination primitives.
 * Zero network requests, zero external dependencies, SSR-safe.
 *
 * Coordinates contextual toolbars, formatting popovers, color pickers,
 * search dropdowns, and navigation menus so only relevant floating layers
 * remain open at any time.
 */

export type FloatingDismissReason =
  | "outside-pointer"
  | "escape"
  | "focus-outside"
  | "conflict"
  | "route-change"
  | "selection-cleared";

export interface FloatingLayerEntry {
  id: string;
  parentId?: string;
  onDismiss: (reason: FloatingDismissReason) => void;
}

const activeLayers = new Map<string, FloatingLayerEntry>();

function isAncestorLayer(
  candidateAncestorId: string,
  childParentId: string | undefined
): boolean {
  let cursor = childParentId;
  let hops = 0;
  while (cursor && hops < 16) {
    if (cursor === candidateAncestorId) return true;
    cursor = activeLayers.get(cursor)?.parentId;
    hops += 1;
  }
  return false;
}

/**
 * Registers an active floating layer in the global client-side registry.
 * Returns a cleanup unregister function that is safe to call multiple times.
 */
export function registerFloatingLayer(entry: FloatingLayerEntry): () => void {
  // Delete before re-inserting so re-registration always moves this layer to the top (LIFO)
  if (activeLayers.has(entry.id)) {
    activeLayers.delete(entry.id);
  }
  activeLayers.set(entry.id, entry);
  return () => {
    const existing = activeLayers.get(entry.id);
    if (existing === entry) {
      activeLayers.delete(entry.id);
    }
  };
}

/**
 * Returns true when `layerId` is currently the topmost registered floating layer
 * (or if the registry is empty), enabling deterministic LIFO Escape handling.
 */
export function isTopmostFloatingLayer(layerId: string): boolean {
  if (activeLayers.size === 0) return true;
  let lastId: string | null = null;
  for (const id of activeLayers.keys()) {
    lastId = id;
  }
  return lastId === layerId;
}

/**
 * Returns true when another active floating layer is currently registered as a
 * descendant (child/grandchild) of `layerId`, so the parent yields outside-click
 * and focus dismissal to the topmost child first.
 */
export function hasChildFloatingLayer(layerId: string): boolean {
  for (const entry of activeLayers.values()) {
    if (entry.id !== layerId && isAncestorLayer(layerId, entry.parentId)) {
      return true;
    }
  }
  return false;
}

/**
 * Broadcasts that a floating layer (or native Radix menu/select) has opened,
 * dismissing all other registered floating layers that are not ancestors
 * of the newly opened layer.
 */
export function notifyFloatingLayerOpened(
  openedId: string,
  parentId?: string
): void {
  const entries = Array.from(activeLayers.values());
  for (const entry of entries) {
    if (entry.id === openedId) continue;
    if (isAncestorLayer(entry.id, parentId)) continue;
    entry.onDismiss("conflict");
  }
}

/**
 * Dismisses every currently registered floating layer (e.g. on route change).
 */
export function dismissAllFloatingLayers(
  reason: FloatingDismissReason = "route-change",
  exceptId?: string
): void {
  const entries = Array.from(activeLayers.values());
  for (const entry of entries) {
    if (exceptId && entry.id === exceptId) continue;
    entry.onDismiss(reason);
  }
}

/**
 * Returns the current number of registered active floating layers (useful for tests & diagnostics).
 */
export function getActiveFloatingLayerCount(): number {
  return activeLayers.size;
}

/**
 * Clears all layer registrations (test utility).
 */
export function resetFloatingLayersForTesting(): void {
  activeLayers.clear();
}

export interface PointerEventLike {
  target: EventTarget | null;
  composedPath?: () => EventTarget[];
}

/**
 * Determines whether a DOM event originated inside any of the allowed container
 * elements or optional CSS selector exclusions. Safely supports `composedPath()`
 * for Shadow DOM, portals, and SVG child elements.
 */
export function isEventTargetInsideElements(
  event: PointerEventLike,
  elements: ReadonlyArray<HTMLElement | null | undefined>,
  ignoreSelectors?: readonly string[]
): boolean {
  const validElements = elements.filter(
    (el): el is HTMLElement => Boolean(el)
  );
  const path =
    typeof event.composedPath === "function" ? event.composedPath() : null;

  const hasElementGlobal = typeof Element !== "undefined";
  const hasNodeGlobal = typeof Node !== "undefined";

  if (path && path.length > 0) {
    for (const node of path) {
      for (const el of validElements) {
        if (node === el) return true;
      }
      if (
        ignoreSelectors &&
        ignoreSelectors.length > 0 &&
        node &&
        ((hasElementGlobal && node instanceof Element) ||
          typeof (node as Element).matches === "function")
      ) {
        for (const selector of ignoreSelectors) {
          if ((node as Element).matches(selector)) return true;
        }
      }
    }
  }

  const target = event.target;
  if (!target) {
    return false;
  }

  for (const el of validElements) {
    if (el === target) return true;
    if (
      hasNodeGlobal &&
      target instanceof Node &&
      typeof el.contains === "function" &&
      el.contains(target)
    ) {
      return true;
    }
  }

  if (ignoreSelectors && ignoreSelectors.length > 0) {
    const targetEl =
      hasElementGlobal && target instanceof Element
        ? target
        : hasNodeGlobal && target instanceof Node
          ? target.parentElement
          : typeof (target as Element).closest === "function"
            ? (target as Element)
            : null;
    if (targetEl) {
      for (const selector of ignoreSelectors) {
        if (targetEl.closest(selector)) {
          return true;
        }
      }
    }
  }

  return false;
}

/**
 * Pure selection-dismissal guard that prevents a contextual selection toolbar
 * from unexpectedly reopening for the exact same selection after the user
 * explicitly dismissed it (e.g. via outside tap, Escape, or conflicting menu),
 * while automatically re-enabling whenever the user clears or modifies selection.
 */
export interface SelectionDismissGuard {
  dismissedKey: string | null;
}

export function createSelectionDismissGuard(): SelectionDismissGuard {
  return { dismissedKey: null };
}

export function buildSelectionKey(from: number, to: number): string | null {
  if (from === to || from < 0 || to < 0) return null;
  const start = Math.min(from, to);
  const end = Math.max(from, to);
  return `${start}:${end}`;
}

export function markSelectionDismissed(
  guard: SelectionDismissGuard,
  key: string | null
): void {
  guard.dismissedKey = key;
}

export function clearSelectionDismissed(guard: SelectionDismissGuard): void {
  guard.dismissedKey = null;
}

/**
 * Evaluates whether a floating selection toolbar should stay suppressed for
 * `currentKey`. Automatically clears the suppression latch once the selection
 * collapses or changes to a new range (e.g. handle drag or fresh highlight).
 */
export function shouldSuppressSelectionReopen(
  guard: SelectionDismissGuard,
  currentKey: string | null
): boolean {
  if (!currentKey) {
    guard.dismissedKey = null;
    return false;
  }
  if (guard.dismissedKey === null) {
    return false;
  }
  if (guard.dismissedKey === currentKey) {
    return true;
  }
  // User actively adjusted selection handles or highlighted a new span
  guard.dismissedKey = null;
  return false;
}
