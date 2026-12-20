/** Coalesce fast input events into one paint, and flush the final input on release. */
export function createFrameTask(paint: () => void) {
  let frame: number | null = null;
  const flush = () => {
    if (frame === null) return;
    cancelAnimationFrame(frame);
    frame = null;
    paint();
  };
  return {
    schedule() {
      if (frame !== null) return;
      frame = requestAnimationFrame(() => {
        frame = null;
        paint();
      });
    },
    flush,
    cancel() {
      if (frame !== null) cancelAnimationFrame(frame);
      frame = null;
    },
  };
}
