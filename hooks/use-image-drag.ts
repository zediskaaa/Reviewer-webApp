"use client";

import * as React from "react";
import type { Editor } from "@tiptap/react";
import { canWrapAt, measureBlockDropPositions, nearestBlockDropPosition, moveBlock } from "@/lib/editor/block-move";
import { placeOnOwnLine, placementFromDrag, type ImagePlacement } from "@/lib/images/layout";
import { createImageDropLayout } from "@/lib/editor/image-drop-layout";
import { createFrameTask } from "@/lib/ui/frame-task";
import { getVisibleRange } from "@/lib/ui/visible-range";

const HOLD_MS = 300;
const HOLD_TOLERANCE_PX = 10;
const MOUSE_THRESHOLD_PX = 5;
const SCROLL_EDGE_PX = 64;
const MAX_SCROLL_STEP_PX = 14;

function findScroller(element: HTMLElement): HTMLElement | null {
  for (let el = element.parentElement; el; el = el.parentElement) {
    if (/auto|scroll/.test(getComputedStyle(el).overflowY) && el.scrollHeight > el.clientHeight + 1) return el;
  }
  return null;
}

/** Move the original image with a compositor transform; commit once on drop. */
export function useImageDrag({ editor, getPos, placement, size, onMoved }: {
  editor: Editor;
  getPos: () => number | undefined;
  placement: ImagePlacement;
  size: { width: number; height: number } | null;
  onMoved?: () => void;
}) {
  const [surface, setSurface] = React.useState<HTMLButtonElement | null>(null);
  const [dragging, setDragging] = React.useState(false);
  const draggingRef = React.useRef(false);
  const suppressClickRef = React.useRef(false);
  const stopRef = React.useRef<(() => void) | null>(null);
  React.useEffect(() => () => stopRef.current?.(), []);
  React.useEffect(() => {
    if (!surface) return;
    const holdPage = (event: TouchEvent) => {
      if (draggingRef.current && event.cancelable) event.preventDefault();
    };
    surface.addEventListener("touchmove", holdPage, { passive: false });
    return () => surface.removeEventListener("touchmove", holdPage);
  }, [surface]);

  const onPointerDown = (event: React.PointerEvent<HTMLButtonElement>) => {
    if (event.button !== 0 || !event.isPrimary || !editor.isEditable || !size) return;
    stopRef.current?.();
    suppressClickRef.current = false;
    const source = event.currentTarget;
    const box = source.closest<HTMLElement>("[data-image-box]");
    const host = editor.view.dom.parentElement;
    const from = getPos();
    if (!box || !host || from === undefined) return;
    const { pointerId } = event;
    const isMouse = event.pointerType === "mouse";
    const { view } = editor;
    const doc = editor.state.doc;
    const start = source.getBoundingClientRect();
    const startX = event.clientX;
    const startY = event.clientY;
    const gripY = (startY - start.top) / start.height;
    let x = startX, y = startY;
    let timer = 0;
    let stopped = false;
    let targets: ReturnType<typeof measureBlockDropPositions> = [];
    let origin: DOMRect;
    let range = { top: 0, bottom: 0 };
    let layout: ReturnType<typeof createImageDropLayout> = null;
    let viewportDirty = false;
    let previousTick = 0;
    let target: { pos: number; placement: ImagePlacement } | null = null;
    let scroller: HTMLElement | null = null;
    let scrollLimit = 0;
    let previousAnchor = "";
    const indicator = document.createElement("div");

    const task = createFrameTask(() => {
      if (stopped || !draggingRef.current) return;
      if (editor.isDestroyed || editor.state.doc !== doc) { stop(); return; }
      if (viewportDirty) { range = getVisibleRange(view.dom); viewportDirty = false; }
      const notes = view.dom.getBoundingClientRect();
      const now = performance.now();
      const elapsed = previousTick ? Math.min(now - previousTick, 32) / (1000 / 60) : 1;
      previousTick = now;
      let scrolled = 0;
      if (scroller) {
        const above = range.top + SCROLL_EDGE_PX - y;
        const below = y - (range.bottom - SCROLL_EDGE_PX);
        const depth = Math.min(Math.max(above, below, 0) / SCROLL_EDGE_PX, 1);
        if (depth > 0) {
          const before = scroller.scrollTop;
          scroller.scrollTop = Math.min(scrollLimit, Math.max(0,
            before + (above > below ? -1 : 1) * depth * MAX_SCROLL_STEP_PX * elapsed));
          scrolled = scroller.scrollTop - before;
        }
      }
      const top = notes.top - scrolled;
      const dx = x - startX - (notes.left - origin.left);
      const dy = y - startY - (top - origin.top);
      const atOrigin = Math.abs(dx) < Math.max(12, start.width * .2) && Math.abs(dy) < Math.max(12, start.height * .2);
      const center = (start.left - origin.left + start.width / 2 + dx) / notes.width;
      let next = atOrigin ? placement : placementFromDrag(placement, center, dx);
      const candidate = nearestBlockDropPosition(targets,
        y - top - gripY * start.height + (next.wrap ? 0 : start.height / 2), next.wrap, next.align);
      const pos = atOrigin ? from : candidate?.pos ?? from;
      if (next.wrap && !canWrapAt(doc, pos)) next = placeOnOwnLine(next);
      next = atOrigin ? placement : { ...next, breakBefore: next.wrap && candidate?.breakBefore === true };
      const valid = x >= notes.left && x <= notes.right && y >= range.top && y <= range.bottom;
      const landing = valid ? layout?.measure(pos, next) : null;
      target = landing ? { pos, placement: next } : null;
      // No editor transactions or live paragraph reflow during motion.
      box.style.transform = `translate3d(${dx}px, ${dy}px, 0)`;
      const parent = indicator.offsetParent as HTMLElement | null;
      indicator.hidden = !landing;
      if (parent && landing) {
        const parentRect = parent.getBoundingClientRect();
        indicator.style.width = `${landing.width}px`;
        indicator.style.height = `${landing.height}px`;
        indicator.style.transform = `translate3d(${notes.left + landing.left - parentRect.left - parent.clientLeft + parent.scrollLeft}px, ${top + landing.top - parentRect.top - parent.clientTop + parent.scrollTop}px, 0)`;
      }
      if (scrolled) task.schedule();
    });
    const onScroll = (e: Event) => {
      if (e.target !== scroller) viewportDirty = true;
      if (draggingRef.current) task.schedule();
    };
    const stop = () => {
      if (stopped) return;
      stopped = true;
      window.clearTimeout(timer);
      task.cancel();
      indicator.remove();
      layout?.destroy();
      box.style.removeProperty("transform");
      box.style.removeProperty("will-change");
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", finish, true);
      window.removeEventListener("pointercancel", cancel, true);
      window.removeEventListener("keydown", escape, true);
      window.removeEventListener("scroll", onScroll, true);
      window.removeEventListener("resize", stop);
      window.removeEventListener("blur", stop);
      if (source.hasPointerCapture(pointerId)) source.releasePointerCapture(pointerId);
      if (scroller) {
        const settled = scroller;
        const scrollTop = settled.scrollTop;
        requestAnimationFrame(() => {
          settled.scrollTop = scrollTop;
          settled.style.overflowAnchor = previousAnchor;
        });
      }
      stopRef.current = null;
      if (draggingRef.current) { draggingRef.current = false; setDragging(false); }
    };
    const lift = () => {
      origin = view.dom.getBoundingClientRect();
      targets = measureBlockDropPositions(view, from);
      layout = createImageDropLayout(view, from, targets, size);
      range = getVisibleRange(view.dom);
      scroller = findScroller(source);
      if (scroller) {
        scrollLimit = scroller.scrollHeight - scroller.clientHeight;
        previousAnchor = scroller.style.overflowAnchor;
        scroller.style.overflowAnchor = "none";
      }
      draggingRef.current = true;
      suppressClickRef.current = true;
      box.style.willChange = "transform";
      setDragging(true);
      try { source.setPointerCapture(pointerId); } catch { /* Pointer may have ended. */ }
      if (!isMouse) navigator.vibrate?.(12);
      indicator.className = "folio-image-drop-indicator";
      indicator.setAttribute("aria-hidden", "true");
      host.append(indicator);
      task.schedule();
    };
    const move = (e: PointerEvent) => {
      if (e.pointerId !== pointerId) return;
      x = e.clientX; y = e.clientY;
      if (draggingRef.current) { task.schedule(); return; }
      const distance = Math.hypot(x - startX, y - startY);
      if (isMouse && distance > MOUSE_THRESHOLD_PX) lift();
      else if (!isMouse && distance > HOLD_TOLERANCE_PX) stop();
    };
    const finish = (e: PointerEvent) => {
      if (e.pointerId !== pointerId) return;
      if (draggingRef.current) { x = e.clientX; y = e.clientY; task.schedule(); task.flush(); }
      const landing = draggingRef.current && !editor.isDestroyed && editor.state.doc === doc ? target : null;
      stop();
      if (landing) {
        const tr = moveBlock(editor.state, from, landing.pos, { ...landing.placement });
        if (tr) { onMoved?.(); view.dispatch(tr); }
      }
    };
    const cancel = (e: PointerEvent) => { if (e.pointerId === pointerId) stop(); };
    const escape = (e: KeyboardEvent) => {
      if (e.key !== "Escape" || !draggingRef.current) return;
      e.preventDefault(); e.stopPropagation(); stop();
    };
    if (!isMouse) timer = window.setTimeout(lift, HOLD_MS);
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", finish, true);
    window.addEventListener("pointercancel", cancel, true);
    window.addEventListener("keydown", escape, true);
    window.addEventListener("scroll", onScroll, { capture: true, passive: true });
    window.addEventListener("resize", stop);
    window.addEventListener("blur", stop);
    stopRef.current = stop;
  };
  const consumeDragClick = () => {
    const wasDrag = suppressClickRef.current;
    suppressClickRef.current = false;
    return wasDrag;
  };
  return { setSurface, dragging, onPointerDown, consumeDragClick };
}
