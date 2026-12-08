"use client";

import * as React from "react";
import { createPortal } from "react-dom";
import { ArrowDown, ArrowUp, Check, GripVertical } from "lucide-react";
import {
  reorderSequenceIndices,
  type SequenceEvaluationResult,
} from "@/lib/memorize/sequence";
import { playSound } from "@/lib/audio/sound-engine";
import { cn } from "@/lib/utils";

export interface SequenceSortableListProps {
  items: readonly string[];
  order: readonly number[];
  onReorder: (nextOrder: number[]) => void;
  evaluation?: SequenceEvaluationResult | null;
  disabled?: boolean;
}

interface ActiveDragVisual {
  origIdx: number;
  text: string;
  slotIndex: number;
  width: number;
  height: number;
  left: number;
  currentTop: number;
}

interface GestureSession {
  mode: "pending_touch" | "pending_mouse" | "dragging";
  pointerId: number;
  pointerType: string;
  origIdx: number;
  startX: number;
  startY: number;
  lastClientY: number;
  currentTop: number;
  grabOffsetY: number;
  cardLeft: number;
  cardWidth: number;
  cardHeight: number;
  initialOrder: number[];
  longPressTimer: number | null;
  capturedOnList: boolean;
}

function findScrollParent(el: HTMLElement | null): HTMLElement | Window {
  let node = el?.parentElement ?? null;
  while (node && node !== document.body && node !== document.documentElement) {
    const style = window.getComputedStyle(node);
    const overflowY = style.overflowY;
    if (
      (overflowY === "auto" || overflowY === "scroll" || overflowY === "overlay") &&
      node.scrollHeight > node.clientHeight + 4
    ) {
      return node;
    }
    node = node.parentElement;
  }
  return window;
}

function prefersReducedMotion(): boolean {
  if (typeof window === "undefined" || !window.matchMedia) return false;
  return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

/**
 * Premium, zero-dependency Pointer Events + FLIP sortable list for Sequence Memorization:
 * - Immediate drag via the GripVertical drag handle (desktop + touch)
 * - 220ms long-press drag on touch item bodies (cancels immediately on scroll so page scrolling stays natural)
 * - Pointer-tracked GPU floating drag overlay (zero per-pixel React re-renders)
 * - Smooth FLIP layout transitions for surrounding siblings AND Move Up / Move Down buttons
 * - Controlled edge auto-scrolling when dragging near scrollable bounds
 * - Safe cancel on Escape / pointercancel / blur restoring exact original order
 * - Full desktop keyboard reordering (Space/Enter to grab, ArrowUp/ArrowDown to move, Escape to cancel)
 */
export function SequenceSortableList({
  items,
  order,
  onReorder,
  evaluation,
  disabled = false,
}: SequenceSortableListProps) {
  const locked = Boolean(disabled || evaluation);

  const listRef = React.useRef<HTMLOListElement | null>(null);
  const rowElsRef = React.useRef<Map<number, HTMLLIElement>>(new Map());
  const prevTopsRef = React.useRef<Map<number, number>>(new Map());
  const floatingElRef = React.useRef<HTMLDivElement | null>(null);
  const gestureRef = React.useRef<GestureSession | null>(null);
  const autoScrollRafRef = React.useRef<number | null>(null);

  const itemsRef = React.useRef<readonly string[]>(items);
  const orderRef = React.useRef<readonly number[]>(order);
  const onReorderRef = React.useRef(onReorder);
  React.useEffect(() => {
    itemsRef.current = items;
    orderRef.current = order;
    onReorderRef.current = onReorder;
  }, [items, order, onReorder]);

  const [activeDrag, setActiveDrag] = React.useState<ActiveDragVisual | null>(
    null
  );
  const [kbGrabbedOrigIdx, setKbGrabbedOrigIdx] = React.useState<number | null>(
    null
  );
  const kbInitialOrderRef = React.useRef<number[] | null>(null);
  const [liveAnnouncement, setLiveAnnouncement] = React.useState("");

  const captureRowTops = React.useCallback(() => {
    const map = new Map<number, number>();
    for (const [origIdx, el] of rowElsRef.current.entries()) {
      map.set(origIdx, el.getBoundingClientRect().top);
    }
    prevTopsRef.current = map;
  }, []);

  // FLIP animation whenever `order` changes (drag swap, Move Up/Down, or keyboard reorder)
  React.useLayoutEffect(() => {
    const prevTops = prevTopsRef.current;
    if (prevTops.size === 0 || prefersReducedMotion()) {
      prevTopsRef.current = new Map();
      return;
    }

    const draggedOrigIdx =
      gestureRef.current?.mode === "dragging"
        ? gestureRef.current.origIdx
        : null;

    const animatedEls: HTMLLIElement[] = [];

    for (const [origIdx, el] of rowElsRef.current.entries()) {
      if (origIdx === draggedOrigIdx) continue;
      const prevTop = prevTops.get(origIdx);
      if (prevTop === undefined) continue;
      const nextTop = el.getBoundingClientRect().top;
      const deltaY = prevTop - nextTop;
      if (Math.abs(deltaY) < 0.75) continue;

      el.style.transition = "none";
      el.style.transform = `translate3d(0, ${deltaY}px, 0)`;
      animatedEls.push(el);
    }

    prevTopsRef.current = new Map();
    if (animatedEls.length === 0) return;

    // Single synchronous layout flush for all inverted siblings
    void listRef.current?.offsetHeight;

    const raf = window.requestAnimationFrame(() => {
      for (const el of animatedEls) {
        el.style.transition = "transform 220ms cubic-bezier(0.22, 1, 0.36, 1)";
        el.style.transform = "translate3d(0, 0, 0)";
      }
    });

    const cleanupTimer = window.setTimeout(() => {
      for (const el of animatedEls) {
        el.style.transition = "";
        el.style.transform = "";
      }
    }, 250);

    return () => {
      window.cancelAnimationFrame(raf);
      window.clearTimeout(cleanupTimer);
    };
  }, [order]);

  const stopAutoScroll = React.useCallback(() => {
    if (autoScrollRafRef.current !== null) {
      window.cancelAnimationFrame(autoScrollRafRef.current);
      autoScrollRafRef.current = null;
    }
  }, []);

  const updateFloatingPosition = React.useCallback((clientY: number) => {
    const g = gestureRef.current;
    if (!g || g.mode !== "dragging") return;
    const rawTop = clientY - g.grabOffsetY;
    const clampedTop = Math.max(
      12,
      Math.min(window.innerHeight - g.cardHeight - 12, rawTop)
    );
    g.currentTop = clampedTop;
    const floating = floatingElRef.current;
    if (floating) {
      floating.style.transform = `translate3d(${g.cardLeft}px, ${clampedTop}px, 0) scale(1.022)`;
    }
  }, []);

  const recomputeDragTarget = React.useCallback(
    (clientY: number) => {
      const g = gestureRef.current;
      if (!g || g.mode !== "dragging") return;

      const currentOrder = orderRef.current;
      const currentSlotIdx = currentOrder.indexOf(g.origIdx);
      if (currentSlotIdx < 0) return;

      const draggedCenterY = clientY - g.grabOffsetY + g.cardHeight / 2;
      const listTop = listRef.current?.getBoundingClientRect().top ?? 0;

      let targetSlotIdx = currentSlotIdx;
      for (let idx = 0; idx < currentOrder.length; idx += 1) {
        const slotOrigIdx = currentOrder[idx]!;
        const el = rowElsRef.current.get(slotOrigIdx);
        if (!el) continue;
        // Use layout offsetTop + listTop so in-flight FLIP transforms never cause rapid-drag oscillation
        const midY = listTop + el.offsetTop + el.offsetHeight / 2;
        if (idx < currentSlotIdx && draggedCenterY < midY) {
          targetSlotIdx = idx;
          break;
        }
        if (idx > currentSlotIdx && draggedCenterY > midY) {
          targetSlotIdx = idx;
        }
      }

      if (targetSlotIdx !== currentSlotIdx) {
        captureRowTops();
        const nextOrder = reorderSequenceIndices(
          currentOrder,
          currentSlotIdx,
          targetSlotIdx
        );
        orderRef.current = nextOrder;
        onReorderRef.current(nextOrder);
        playSound("sequenceShift");
        setActiveDrag((prev) =>
          prev
            ? { ...prev, slotIndex: targetSlotIdx, currentTop: g.currentTop }
            : prev
        );
      }
    },
    [captureRowTops]
  );

  const startAutoScrollLoop = React.useCallback(() => {
    if (autoScrollRafRef.current !== null) return;

    const tick = () => {
      const g = gestureRef.current;
      if (!g || g.mode !== "dragging") {
        autoScrollRafRef.current = null;
        return;
      }

      const scrollParent = findScrollParent(listRef.current);
      const edgeZone = 68;
      const pointerY = g.lastClientY;

      let topEdge = 0;
      let bottomEdge = window.innerHeight;
      if (scrollParent instanceof HTMLElement) {
        const rect = scrollParent.getBoundingClientRect();
        topEdge = rect.top;
        bottomEdge = rect.bottom;
      }

      let scrollDelta = 0;
      if (pointerY < topEdge + edgeZone) {
        const ratio = Math.max(
          0,
          Math.min(1, (topEdge + edgeZone - pointerY) / edgeZone)
        );
        scrollDelta = -Math.ceil(2 + ratio * 9);
      } else if (pointerY > bottomEdge - edgeZone) {
        const ratio = Math.max(
          0,
          Math.min(1, (pointerY - (bottomEdge - edgeZone)) / edgeZone)
        );
        scrollDelta = Math.ceil(2 + ratio * 9);
      }

      if (scrollDelta !== 0) {
        if (scrollParent instanceof HTMLElement) {
          scrollParent.scrollTop += scrollDelta;
        } else {
          window.scrollBy(0, scrollDelta);
        }
        recomputeDragTarget(pointerY);
      }

      autoScrollRafRef.current = window.requestAnimationFrame(tick);
    };

    autoScrollRafRef.current = window.requestAnimationFrame(tick);
  }, [recomputeDragTarget]);

  const cleanupGlobalListenersRef = React.useRef<(() => void) | null>(null);

  const finishGesture = React.useCallback(
    (cancelled: boolean) => {
      const g = gestureRef.current;
      if (!g) return;

      if (g.longPressTimer !== null) {
        window.clearTimeout(g.longPressTimer);
      }
      if (g.capturedOnList && listRef.current) {
        try {
          if (listRef.current.hasPointerCapture(g.pointerId)) {
            listRef.current.releasePointerCapture(g.pointerId);
          }
        } catch {
          // Ignore if pointer capture was already released
        }
      }
      stopAutoScroll();
      document.body.classList.remove("folio-seq-dragging-body");
      cleanupGlobalListenersRef.current?.();
      cleanupGlobalListenersRef.current = null;

      const latestItems = itemsRef.current;
      if (cancelled && g.mode === "dragging") {
        captureRowTops();
        orderRef.current = g.initialOrder;
        onReorderRef.current(g.initialOrder);
        playSound("memorizeConceal");
        setLiveAnnouncement("Reordering canceled. Original order restored.");
      } else if (g.mode === "dragging") {
        playSound("sequenceDrop");
        const finalPos = orderRef.current.indexOf(g.origIdx) + 1;
        if (finalPos > 0) {
          setLiveAnnouncement(
            `Placed ${latestItems[g.origIdx] ?? "item"} at position ${finalPos} of ${latestItems.length}.`
          );
        }
      }

      gestureRef.current = null;
      setActiveDrag(null);
    },
    [captureRowTops, stopAutoScroll]
  );

  const finishGestureRef = React.useRef(finishGesture);
  React.useEffect(() => {
    finishGestureRef.current = finishGesture;
  }, [finishGesture]);

  // Clean up only when evaluation locks the list or the component truly unmounts
  // (never when `items` receives a new array reference from background session auto-save).
  React.useEffect(() => {
    if (locked && gestureRef.current) {
      finishGestureRef.current(true);
    }
  }, [locked]);

  React.useEffect(() => {
    return () => {
      if (gestureRef.current) {
        finishGestureRef.current(false);
      }
    };
  }, []);

  const activateDrag = React.useCallback(() => {
    const g = gestureRef.current;
    if (!g || g.mode === "dragging") return;
    if (g.longPressTimer !== null) {
      window.clearTimeout(g.longPressTimer);
      g.longPressTimer = null;
    }

    const rowEl = rowElsRef.current.get(g.origIdx);
    if (rowEl) {
      const rect = rowEl.getBoundingClientRect();
      g.cardLeft = rect.left;
      g.cardWidth = rect.width;
      g.cardHeight = rect.height;
      g.grabOffsetY = Math.max(
        10,
        Math.min(rect.height - 10, g.lastClientY - rect.top)
      );
    }

    g.mode = "dragging";
    // Capture the active pointer on the stationary <ol> container so reordering child <li>
    // nodes in the DOM never detaches the touch target or triggers spurious pointercancel.
    if (
      listRef.current &&
      typeof listRef.current.setPointerCapture === "function"
    ) {
      try {
        listRef.current.setPointerCapture(g.pointerId);
        g.capturedOnList = true;
      } catch {
        // Ignore if pointer cannot be captured (e.g. synthetic test events)
      }
    }

    playSound("sequencePickup");
    document.body.classList.add("folio-seq-dragging-body");
    try {
      window.getSelection()?.removeAllRanges();
    } catch {
      // Ignore selection API errors
    }
    if (g.pointerType === "touch" && typeof navigator !== "undefined") {
      try {
        navigator.vibrate?.(12);
      } catch {
        // Vibration not supported
      }
    }

    const slotIndex = Math.max(0, orderRef.current.indexOf(g.origIdx));
    const currentTop = Math.max(
      12,
      Math.min(
        window.innerHeight - g.cardHeight - 12,
        g.lastClientY - g.grabOffsetY
      )
    );
    g.currentTop = currentTop;

    setActiveDrag({
      origIdx: g.origIdx,
      text: itemsRef.current[g.origIdx] ?? "",
      slotIndex,
      width: g.cardWidth,
      height: g.cardHeight,
      left: g.cardLeft,
      currentTop,
    });
    startAutoScrollLoop();
  }, [startAutoScrollLoop]);

  const beginPointerGesture = (
    event: React.PointerEvent,
    origIdx: number,
    immediate: boolean
  ) => {
    if (locked) return;
    if (event.pointerType === "mouse" && event.button !== 0) return;
    if (gestureRef.current) return;

    const rowEl = rowElsRef.current.get(origIdx);
    if (!rowEl) return;
    const rect = rowEl.getBoundingClientRect();

    if (immediate) {
      event.preventDefault();
    }

    const session: GestureSession = {
      mode: immediate
        ? "pending_mouse"
        : event.pointerType === "touch"
          ? "pending_touch"
          : "pending_mouse",
      pointerId: event.pointerId,
      pointerType: event.pointerType,
      origIdx,
      startX: event.clientX,
      startY: event.clientY,
      lastClientY: event.clientY,
      currentTop: rect.top,
      grabOffsetY: Math.max(
        10,
        Math.min(rect.height - 10, event.clientY - rect.top)
      ),
      cardLeft: rect.left,
      cardWidth: rect.width,
      cardHeight: rect.height,
      initialOrder: [...orderRef.current],
      longPressTimer: null,
      capturedOnList: false,
    };

    gestureRef.current = session;

    const onPointerMove = (moveEvent: PointerEvent) => {
      const g = gestureRef.current;
      if (!g || moveEvent.pointerId !== g.pointerId) return;
      g.lastClientY = moveEvent.clientY;

      if (g.mode === "pending_touch") {
        const dx = Math.abs(moveEvent.clientX - g.startX);
        const dy = Math.abs(moveEvent.clientY - g.startY);
        // Cancel long-press immediately if user intends to scroll the page
        if (dx > 8 || dy > 8) {
          finishGesture(false);
        }
        return;
      }

      if (g.mode === "pending_mouse") {
        const dx = Math.abs(moveEvent.clientX - g.startX);
        const dy = Math.abs(moveEvent.clientY - g.startY);
        if (dx >= 4 || dy >= 4) {
          activateDrag();
        }
        return;
      }

      // Actively dragging
      updateFloatingPosition(moveEvent.clientY);
      recomputeDragTarget(moveEvent.clientY);
    };

    const onTouchMovePreventScroll = (touchEvent: TouchEvent) => {
      if (gestureRef.current?.mode === "dragging") {
        touchEvent.preventDefault();
      }
    };

    const onPointerUp = (upEvent: PointerEvent) => {
      const g = gestureRef.current;
      if (!g || upEvent.pointerId !== g.pointerId) return;
      finishGesture(false);
    };

    const onPointerCancel = (cancelEvent: PointerEvent) => {
      const g = gestureRef.current;
      if (!g || cancelEvent.pointerId !== g.pointerId) return;
      finishGesture(true);
    };

    const onKeyDown = (keyEvent: KeyboardEvent) => {
      if (keyEvent.key === "Escape" && gestureRef.current?.mode === "dragging") {
        keyEvent.preventDefault();
        finishGesture(true);
      }
    };

    const onWindowBlur = () => {
      if (gestureRef.current?.mode === "dragging") {
        finishGesture(true);
      }
    };

    window.addEventListener("pointermove", onPointerMove, { passive: true });
    window.addEventListener("touchmove", onTouchMovePreventScroll, {
      passive: false,
      capture: true,
    });
    window.addEventListener("pointerup", onPointerUp);
    window.addEventListener("pointercancel", onPointerCancel);
    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("blur", onWindowBlur);

    cleanupGlobalListenersRef.current = () => {
      window.removeEventListener("pointermove", onPointerMove);
      window.removeEventListener("touchmove", onTouchMovePreventScroll, {
        capture: true,
      });
      window.removeEventListener("pointerup", onPointerUp);
      window.removeEventListener("pointercancel", onPointerCancel);
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("blur", onWindowBlur);
    };

    if (immediate) {
      activateDrag();
    } else if (session.mode === "pending_touch") {
      session.longPressTimer = window.setTimeout(() => {
        if (gestureRef.current === session && session.mode === "pending_touch") {
          activateDrag();
        }
      }, 220);
    }
  };

  const handleMoveButton = (slotIdx: number, delta: -1 | 1) => {
    if (locked) return;
    const targetIdx = slotIdx + delta;
    if (targetIdx < 0 || targetIdx >= order.length) return;
    captureRowTops();
    const nextOrder = reorderSequenceIndices(order, slotIdx, targetIdx);
    onReorder(nextOrder);
    playSound("sequenceShift");
    const movedOrig = order[slotIdx];
    if (movedOrig !== undefined) {
      setLiveAnnouncement(
        `Moved ${items[movedOrig] ?? "item"} to position ${targetIdx + 1} of ${order.length}.`
      );
    }
  };

  const handleHandleKeyDown = (
    event: React.KeyboardEvent<HTMLButtonElement>,
    origIdx: number,
    slotIdx: number
  ) => {
    if (locked) return;

    if (event.key === " " || event.key === "Enter") {
      event.preventDefault();
      if (kbGrabbedOrigIdx === origIdx) {
        setKbGrabbedOrigIdx(null);
        kbInitialOrderRef.current = null;
        playSound("sequenceDrop");
        setLiveAnnouncement(
          `Dropped ${items[origIdx] ?? "item"} at position ${slotIdx + 1} of ${order.length}.`
        );
      } else {
        kbInitialOrderRef.current = [...order];
        setKbGrabbedOrigIdx(origIdx);
        playSound("sequencePickup");
        setLiveAnnouncement(
          `Grabbed ${items[origIdx] ?? "item"} at position ${slotIdx + 1}. Use Up and Down arrow keys to reorder, Enter to drop, Escape to cancel.`
        );
      }
      return;
    }

    if (kbGrabbedOrigIdx !== origIdx) return;

    if (event.key === "ArrowUp") {
      event.preventDefault();
      if (slotIdx > 0) {
        captureRowTops();
        const nextOrder = reorderSequenceIndices(order, slotIdx, slotIdx - 1);
        onReorder(nextOrder);
        playSound("sequenceShift");
        setLiveAnnouncement(
          `Moved ${items[origIdx] ?? "item"} to position ${slotIdx} of ${order.length}.`
        );
      }
    } else if (event.key === "ArrowDown") {
      event.preventDefault();
      if (slotIdx < order.length - 1) {
        captureRowTops();
        const nextOrder = reorderSequenceIndices(order, slotIdx, slotIdx + 1);
        onReorder(nextOrder);
        playSound("sequenceShift");
        setLiveAnnouncement(
          `Moved ${items[origIdx] ?? "item"} to position ${slotIdx + 2} of ${order.length}.`
        );
      }
    } else if (event.key === "Escape") {
      event.preventDefault();
      if (kbInitialOrderRef.current) {
        captureRowTops();
        onReorder(kbInitialOrderRef.current);
      }
      kbInitialOrderRef.current = null;
      setKbGrabbedOrigIdx(null);
      playSound("memorizeConceal");
      setLiveAnnouncement("Reordering canceled. Original order restored.");
    }
  };

  return (
    <>
      <span className="sr-only" aria-live="assertive" aria-atomic="true">
        {liveAnnouncement}
      </span>

      <ol
        ref={listRef}
        aria-label="Sortable sequence items"
        className={cn(
          "relative space-y-2 rounded-[18px] border border-border bg-surface-subtle/40 p-3 sm:p-4",
          activeDrag && "touch-none"
        )}
      >
        {order.map((origIdx, slotIdx) => {
          const itemText = items[origIdx] ?? "";
          const evalSlot = evaluation?.slots[slotIdx];
          const isBeingDragged = activeDrag?.origIdx === origIdx;
          const isKbGrabbed = kbGrabbedOrigIdx === origIdx;

          return (
            <li
              key={origIdx}
              ref={(node) => {
                if (node) {
                  rowElsRef.current.set(origIdx, node);
                } else {
                  rowElsRef.current.delete(origIdx);
                }
              }}
              onPointerDown={(e) => {
                const target = e.target as HTMLElement | null;
                if (target?.closest("[data-seq-control='true']")) return;
                beginPointerGesture(e, origIdx, false);
              }}
              className={cn(
                "relative flex min-h-[48px] items-center gap-2.5 rounded-[13px] border px-3 py-2.5 select-none transition-colors duration-150",
                isBeingDragged
                  ? "border-dashed border-brand/55 bg-brand-soft/35"
                  : evalSlot
                    ? evalSlot.correct
                      ? "border-success/50 bg-success-soft/45"
                      : "border-destructive/50 bg-destructive-soft/45"
                    : isKbGrabbed
                      ? "border-brand bg-brand-soft/45 ring-2 ring-brand/25"
                      : "border-border bg-card hover:border-border-strong"
              )}
            >
              <span
                className={cn(
                  "w-5 shrink-0 text-xs font-semibold tabular-nums",
                  isBeingDragged
                    ? "text-brand-text"
                    : "text-subtle-foreground"
                )}
              >
                {slotIdx + 1}.
              </span>

              {/* Keep original row contents mounted & invisible while dragged so tall cards
                  preserve exact slot height and the active touch handle never unmounts mid-drag */}
              <div
                aria-hidden={isBeingDragged || undefined}
                className={cn(
                  "flex min-w-0 flex-1 items-center gap-2.5",
                  isBeingDragged && "invisible pointer-events-none"
                )}
              >
                {!locked ? (
                  <button
                    type="button"
                    data-seq-control="true"
                    onPointerDown={(e) => {
                      e.stopPropagation();
                      beginPointerGesture(e, origIdx, true);
                    }}
                    onKeyDown={(e) => handleHandleKeyDown(e, origIdx, slotIdx)}
                    aria-label={`Drag handle for ${itemText}, position ${slotIdx + 1} of ${order.length}`}
                    aria-roledescription="sortable item"
                    aria-pressed={isKbGrabbed}
                    title="Drag to reorder (or press Space then Arrow keys)"
                    style={{ touchAction: "none" }}
                    className="inline-flex h-8 w-7 shrink-0 items-center justify-center rounded-lg text-subtle-foreground hover:bg-surface-subtle hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring cursor-grab active:cursor-grabbing"
                  >
                    <GripVertical className="h-4 w-4" aria-hidden="true" />
                  </button>
                ) : null}

                <span
                  className={cn(
                    "min-w-0 flex-1 break-words text-sm font-medium text-foreground",
                    !locked && "cursor-grab"
                  )}
                >
                  {itemText}
                </span>

                {!locked ? (
                  <div
                    data-seq-control="true"
                    className="flex shrink-0 items-center gap-0.5"
                  >
                    <button
                      type="button"
                      disabled={slotIdx === 0}
                      onClick={() => handleMoveButton(slotIdx, -1)}
                      aria-label={`Move "${itemText}" up`}
                      className="inline-flex h-8 w-8 items-center justify-center rounded-full text-muted-foreground transition-colors hover:bg-surface-subtle hover:text-foreground disabled:opacity-25 cursor-pointer disabled:cursor-default focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                    >
                      <ArrowUp className="h-3.5 w-3.5" aria-hidden="true" />
                    </button>
                    <button
                      type="button"
                      disabled={slotIdx === order.length - 1}
                      onClick={() => handleMoveButton(slotIdx, 1)}
                      aria-label={`Move "${itemText}" down`}
                      className="inline-flex h-8 w-8 items-center justify-center rounded-full text-muted-foreground transition-colors hover:bg-surface-subtle hover:text-foreground disabled:opacity-25 cursor-pointer disabled:cursor-default focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                    >
                      <ArrowDown className="h-3.5 w-3.5" aria-hidden="true" />
                    </button>
                  </div>
                ) : evalSlot?.correct ? (
                  <Check
                    className="h-4 w-4 shrink-0 text-success-text"
                    aria-hidden="true"
                  />
                ) : (
                  <span className="max-w-[44%] shrink-0 text-right text-[11px] font-medium text-destructive-text">
                    Expected: {evalSlot?.expectedText}
                  </span>
                )}
              </div>

              {isBeingDragged ? (
                <span
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-y-0 left-10 right-3 flex items-center text-xs font-medium text-brand-text/80"
                >
                  Drop here (position {slotIdx + 1})
                </span>
              ) : null}
            </li>
          );
        })}
      </ol>

      {/* Elevated Pointer-Tracked Floating Drag Card */}
      {typeof document !== "undefined" && activeDrag
        ? createPortal(
            <div
              ref={floatingElRef}
              aria-hidden="true"
              style={{
                top: 0,
                left: 0,
                width: `${activeDrag.width}px`,
                minHeight: `${activeDrag.height}px`,
                transform: `translate3d(${activeDrag.left}px, ${activeDrag.currentTop}px, 0) scale(1.022)`,
              }}
              className="folio-seq-floating flex items-center gap-2.5 rounded-[13px] border border-brand/65 bg-card px-3 py-2.5 text-foreground"
            >
              <span className="w-5 shrink-0 text-xs font-semibold text-brand-text tabular-nums">
                {activeDrag.slotIndex + 1}.
              </span>
              <span className="inline-flex h-8 w-7 shrink-0 items-center justify-center rounded-lg bg-brand-soft/65 text-brand-text">
                <GripVertical className="h-4 w-4" aria-hidden="true" />
              </span>
              <span className="min-w-0 flex-1 break-words text-sm font-medium text-foreground">
                {activeDrag.text}
              </span>
            </div>,
            document.body
          )
        : null}
    </>
  );
}
