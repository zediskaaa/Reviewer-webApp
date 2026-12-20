"use client";

import * as React from "react";
import { createFrameTask } from "@/lib/ui/frame-task";

/** Native slider input paints at most once a frame; editor attributes change on release. */
export function StudyImageWidthControl({ width, max, onPreview, onCommit, onCancel }: {
  width: number;
  max: number;
  onPreview: (width: number) => void;
  onCommit: (width: number) => void;
  onCancel: () => void;
}) {
  const inputRef = React.useRef<HTMLInputElement>(null);
  const outputRef = React.useRef<HTMLOutputElement>(null);
  const stopPointerRef = React.useRef<(() => void) | null>(null);
  const sessionRef = React.useRef<{
    value: number;
    task: ReturnType<typeof createFrameTask>;
    cancel: () => void;
  } | null>(null);
  const updateFill = (value: number) => {
    inputRef.current?.style.setProperty("--image-width-fill", `${(value - 20) / (max - 20) * 100}%`);
    inputRef.current?.setAttribute("aria-valuetext", `${value}% width`);
  };
  React.useEffect(() => {
    if (inputRef.current) inputRef.current.value = String(width);
    if (outputRef.current) outputRef.current.value = `${width}%`;
    inputRef.current?.style.setProperty("--image-width-fill", `${(width - 20) / (max - 20) * 100}%`);
    return () => {
      stopPointerRef.current?.();
      const session = sessionRef.current;
      sessionRef.current = null;
      session?.task.cancel();
      session?.cancel();
    };
  }, [width, max]);

  const preview = () => {
    const value = Number(inputRef.current?.value ?? width);
    if (!sessionRef.current) {
      const session = {
        value,
        cancel: onCancel,
        task: createFrameTask(() => {
          onPreview(session.value);
          updateFill(session.value);
          if (outputRef.current) outputRef.current.value = `${session.value}%`;
        }),
      };
      sessionRef.current = session;
    }
    sessionRef.current.value = value;
    sessionRef.current.task.schedule();
  };
  const commit = () => {
    stopPointerRef.current?.();
    const session = sessionRef.current;
    if (!session) return;
    session.value = Number(inputRef.current?.value ?? session.value);
    session.task.schedule();
    session.task.flush();
    sessionRef.current = null;
    onCommit(session.value);
  };
  const cancel = () => {
    stopPointerRef.current?.();
    const session = sessionRef.current;
    if (!session) return;
    sessionRef.current = null;
    session.task.cancel();
    session.cancel();
    if (inputRef.current) inputRef.current.value = String(width);
    if (outputRef.current) outputRef.current.value = `${width}%`;
    updateFill(width);
  };
  const startPointer = (event: React.PointerEvent<HTMLInputElement>) => {
    if (event.button !== 0 || !event.isPrimary) return;
    event.preventDefault();
    event.stopPropagation();
    stopPointerRef.current?.();
    const input = event.currentTarget;
    const { pointerId } = event;
    const rect = input.getBoundingClientRect();
    const min = Number(input.min);
    const limit = Number(input.max);
    const setFromPointer = (clientX: number) => {
      // Match the 16px thumb's travel, independent of the browser's internal
      // range dragging (which aborts when a floating panel changes position).
      const fraction = Math.max(0, Math.min(1, (clientX - rect.left - 8) / Math.max(1, rect.width - 16)));
      input.value = String(Math.round(min + fraction * (limit - min)));
      preview();
    };
    const stop = () => {
      stopPointerRef.current = null;
      window.removeEventListener("pointerup", release, true);
      window.removeEventListener("pointermove", move, true);
      window.removeEventListener("pointercancel", abort, true);
      window.removeEventListener("blur", cancel);
      window.removeEventListener("keydown", escape, true);
      if (input.hasPointerCapture(pointerId)) input.releasePointerCapture(pointerId);
    };
    const move = (e: PointerEvent) => {
      if (e.pointerId !== pointerId) return;
      if (e.cancelable) e.preventDefault();
      setFromPointer(e.clientX);
    };
    const release = (e: PointerEvent) => {
      if (e.pointerId !== pointerId) return;
      setFromPointer(e.clientX);
      commit();
    };
    const abort = (e: PointerEvent) => { if (e.pointerId === pointerId) cancel(); };
    const escape = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      e.preventDefault(); e.stopPropagation(); cancel();
    };
    // A moving float or popover can lose native capture. Release still reaches
    // these window capture listeners, so the final width is never discarded.
    window.addEventListener("pointerup", release, true);
    window.addEventListener("pointermove", move, { capture: true, passive: false });
    window.addEventListener("pointercancel", abort, true);
    window.addEventListener("blur", cancel);
    window.addEventListener("keydown", escape, true);
    stopPointerRef.current = stop;
    input.focus({ preventScroll: true });
    setFromPointer(event.clientX);
    try { input.setPointerCapture(pointerId); } catch { /* Pointer already ended. */ }
  };
  return (
    <label className="flex flex-col gap-2 text-xs font-medium text-muted-foreground">
      <span className="flex items-center justify-between">Image width <output ref={outputRef}>{width}%</output></span>
      <input
        ref={inputRef}
        type="range"
        min={20}
        max={max}
        step={1}
        defaultValue={width}
        aria-valuetext={`${width}% width`}
        onChange={preview}
        onPointerDown={startPointer}
        onPointerUp={commit}
        onPointerCancel={cancel}
        onKeyUp={commit}
        onBlur={() => { if (!stopPointerRef.current) commit(); }}
        className="folio-image-width-slider h-11 w-full touch-none cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
      />
    </label>
  );
}
