"use client";

import * as React from "react";

interface ImageExtent {
  images: Set<HTMLElement>;
  observer: ResizeObserver;
  schedule: () => void;
  destroy: () => void;
}
const extents = new WeakMap<HTMLElement, ImageExtent>();

/** Keep displaced pictures inside the note's height in both edit and read modes. */
export function useImageExtent(ref: React.RefObject<HTMLElement | null>, layoutKey: string) {
  React.useLayoutEffect(() => {
    const image = ref.current;
    const root = image?.closest<HTMLElement>(".reviewer-prose");
    if (!image || !root) return;
    let extent = extents.get(root);
    if (!extent) {
      const originalMinHeight = root.style.minHeight;
      const images = new Set<HTMLElement>();
      let frame = 0;
      const schedule = () => {
        cancelAnimationFrame(frame);
        frame = requestAnimationFrame(() => {
          root.style.minHeight = originalMinHeight;
          const bounds = root.getBoundingClientRect();
          const padding = parseFloat(getComputedStyle(root).paddingBottom) || 0;
          const bottom = Math.max(bounds.bottom, ...Array.from(images, (el) => el.getBoundingClientRect().bottom + padding));
          if (bottom > bounds.bottom + .5) root.style.minHeight = `${bottom - bounds.top}px`;
        });
      };
      let width = root.getBoundingClientRect().width;
      const observer = new ResizeObserver((entries) => {
        // Ignore our own height reservation; react to viewport and image sizing.
        const nextWidth = root.getBoundingClientRect().width;
        if (nextWidth !== width || entries.some((entry) => entry.target !== root)) schedule();
        width = nextWidth;
      });
      observer.observe(root);
      window.addEventListener("resize", schedule);
      extent = { images, observer, schedule, destroy: () => {
        cancelAnimationFrame(frame);
        observer.disconnect();
        window.removeEventListener("resize", schedule);
        root.style.minHeight = originalMinHeight;
        extents.delete(root);
      } };
      extents.set(root, extent);
    }
    extent.images.add(image);
    extent.observer.observe(image);
    extent.schedule();
    return () => {
      extent.images.delete(image);
      extent.observer.unobserve(image);
      if (!extent.images.size) extent.destroy();
      else extent.schedule();
    };
  }, [ref, layoutKey]);
}
