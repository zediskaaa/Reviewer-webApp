"use client";

import * as React from "react";
import { imageFrameWidth, imagePixelWidth, imageLayoutContainer, MAX_WRAPPED_WIDTH_PERCENT, clampImageWidth } from "@/lib/images/layout";
import { createFrameTask } from "@/lib/ui/frame-task";
import type { ImageAlignment } from "@/types/database";

interface ResizeSession {
  target: HTMLElement;
  figure: HTMLElement;
  indicator: HTMLElement;
  originalWidth: string;
  originalBreakBefore: boolean;
  containerWidth: number;
  gutter: number;
}
function restore(session: ResizeSession | null) {
  if (!session) return;
  session.target.style.width = session.originalWidth;
  if (session.originalBreakBefore) session.figure.dataset.imageBreak = "";
  else delete session.figure.dataset.imageBreak;
  delete session.figure.dataset.imageResizing;
  session.indicator.hidden = true;
}

/** A temporary DOM preview avoids serializing and saving the note on every input. */
export function useImageResize({ width, wrap, align = "center", size, figureRef, frameRef, indicatorRef, commit }: {
  width: number;
  wrap: boolean;
  align?: ImageAlignment;
  size: { width: number; height: number } | null;
  figureRef: React.RefObject<HTMLElement | null>;
  frameRef: React.RefObject<HTMLDivElement | null>;
  indicatorRef: React.RefObject<HTMLSpanElement | null>;
  commit: (width: number) => void;
}) {
  const sessionRef = React.useRef<ResizeSession | null>(null);
  const cornerStopRef = React.useRef<(() => void) | null>(null);
  React.useEffect(() => () => {
    cornerStopRef.current?.();
    restore(sessionRef.current);
    sessionRef.current = null;
  }, [width, wrap, align, size?.width, size?.height]);

  const cancel = () => { restore(sessionRef.current); sessionRef.current = null; };
  const preview = (percent: number) => {
    if (!sessionRef.current) {
      const figure = figureRef.current;
      const target = wrap ? figure : frameRef.current;
      const indicator = indicatorRef.current;
      const parent = figure ? imageLayoutContainer(figure) : null;
      if (!figure || !target || !indicator || !parent) return;
      const parentStyle = getComputedStyle(parent);
      const figureStyle = getComputedStyle(figure);
      sessionRef.current = {
        target, figure, indicator, originalWidth: target.style.width,
        originalBreakBefore: figure.hasAttribute("data-image-break"),
        containerWidth: parent.clientWidth - parseFloat(parentStyle.paddingLeft) - parseFloat(parentStyle.paddingRight),
        gutter: wrap ? parseFloat(figureStyle.marginLeft) + parseFloat(figureStyle.marginRight) : 0,
      };
      figure.dataset.imageResizing = "";
    }
    const session = sessionRef.current;
    const pixels = size ? imagePixelWidth({ align, wrap, widthPercent: percent }, session.containerWidth, size, session.gutter)
      : session.containerWidth * percent / 100 - session.gutter;
    // Paint the real footprint so both images and text reflow live. The options
    // panel stays pinned independently, keeping the slider under the pointer.
    session.target.style.width = imageFrameWidth(percent, size, wrap);
    if (percent !== width) delete session.figure.dataset.imageBreak;
    else if (session.originalBreakBefore) session.figure.dataset.imageBreak = "";
    session.indicator.textContent = `${percent}% · ${Math.round(pixels)}px`;
    session.indicator.hidden = false;
  };
  const finish = (percent: number) => {
    if (percent === width) { cancel(); return; }
    const session = sessionRef.current;
    sessionRef.current = null;
    if (session) {
      delete session.figure.dataset.imageResizing;
      session.indicator.hidden = true;
    }
    // Leave the final preview in place until React applies the same saved size;
    // restoring the old footprint here would flash the previous row on release.
    try { commit(percent); }
    catch (error) { restore(session); throw error; }
  };
  const onCornerPointerDown = (event: React.PointerEvent<HTMLButtonElement>) => {
    if (event.button !== 0 || !event.isPrimary || !size) return;
    event.preventDefault();
    event.stopPropagation();
    cornerStopRef.current?.();
    const figure = figureRef.current;
    const frame = frameRef.current;
    const parent = figure ? imageLayoutContainer(figure) : null;
    if (!figure || !frame || !parent) return;
    const handle = event.currentTarget;
    const { pointerId, clientX } = event;
    const style = getComputedStyle(parent);
    const full = parent.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight);
    if (full <= 0) return;
    const initial = frame.getBoundingClientRect().width;
    const figureStyle = getComputedStyle(figure);
    const gutter = wrap ? parseFloat(figureStyle.marginLeft) + parseFloat(figureStyle.marginRight) : 0;
    const factor = align === "right" ? -1 : !wrap && align === "center" ? 2 : 1;
    let next = width;
    let moved = false;
    const task = createFrameTask(() => preview(next));
    const cleanup = () => {
      task.cancel();
      window.removeEventListener("pointermove", move, true);
      window.removeEventListener("pointerup", release, true);
      window.removeEventListener("pointercancel", abort, true);
      window.removeEventListener("keydown", escape, true);
      window.removeEventListener("blur", stop);
      window.removeEventListener("resize", stop);
      if (handle.hasPointerCapture(pointerId)) handle.releasePointerCapture(pointerId);
      delete figure.dataset.imageResizing;
      cornerStopRef.current = null;
    };
    const stop = () => { cleanup(); cancel(); };
    const move = (e: PointerEvent) => {
      if (e.pointerId !== pointerId) return;
      const delta = (e.clientX - clientX) * factor;
      if (!moved && Math.abs(delta) < 2) return;
      moved = true;
      next = Math.min(wrap ? MAX_WRAPPED_WIDTH_PERCENT : 100, clampImageWidth((initial + gutter + delta) / full * 100));
      task.schedule();
    };
    const release = (e: PointerEvent) => {
      if (e.pointerId !== pointerId) return;
      move(e);
      task.flush();
      cleanup();
      if (moved) finish(next);
    };
    const abort = (e: PointerEvent) => { if (e.pointerId === pointerId) stop(); };
    const escape = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      e.preventDefault(); e.stopPropagation(); stop();
    };
    figure.dataset.imageResizing = "";
    handle.setPointerCapture(pointerId);
    // Float reflow can release native capture in Chromium. Window capture
    // listeners still track this pointer and commit its final size reliably.
    window.addEventListener("pointermove", move, true);
    window.addEventListener("pointerup", release, true);
    window.addEventListener("pointercancel", abort, true);
    window.addEventListener("keydown", escape, true);
    window.addEventListener("blur", stop);
    window.addEventListener("resize", stop);
    cornerStopRef.current = stop;
  };
  return {
    preview,
    cancel,
    commit: finish,
    onCornerPointerDown,
    onCornerKeyDown: (event: React.KeyboardEvent<HTMLButtonElement>) => {
      if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return;
      event.preventDefault(); event.stopPropagation();
      const direction = (event.key === "ArrowRight" ? 1 : -1) * (align === "right" ? -1 : 1);
      finish(Math.min(wrap ? MAX_WRAPPED_WIDTH_PERCENT : 100, clampImageWidth(width + direction * (event.shiftKey ? 5 : 1))));
    },
  };
}
