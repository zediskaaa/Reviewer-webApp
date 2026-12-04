"use client";

import * as React from "react";
import { cn } from "@/lib/utils";

export interface ScrollRevealProps {
  children: React.ReactNode;
  variant?: "rise" | "scale" | "mask";
  delayMs?: number;
  className?: string;
}

/**
 * Lightweight, GPU-only scroll choreography wrapper for below-the-fold editorial
 * sections. Uses a one-shot IntersectionObserver (immediately disconnects after
 * revealing), never animates layout geometry, and degrades instantaneously under
 * `prefers-reduced-motion: reduce`.
 */
export function ScrollReveal({
  children,
  variant = "rise",
  delayMs = 0,
  className,
}: ScrollRevealProps) {
  const ref = React.useRef<HTMLDivElement | null>(null);
  const [revealed, setRevealed] = React.useState(false);

  React.useEffect(() => {
    const node = ref.current;
    if (!node) return;

    if (typeof IntersectionObserver === "undefined") {
      const frame = window.requestAnimationFrame(() => setRevealed(true));
      return () => window.cancelAnimationFrame(frame);
    }

    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          setRevealed(true);
          observer.disconnect();
        }
      },
      { threshold: 0.12, rootMargin: "0px 0px -44px 0px" }
    );

    observer.observe(node);
    return () => observer.disconnect();
  }, []);

  return (
    <div
      ref={ref}
      data-reveal-variant={variant}
      data-revealed={revealed ? "true" : "false"}
      style={
        delayMs > 0
          ? ({ "--reveal-delay": `${delayMs}ms` } as React.CSSProperties)
          : undefined
      }
      className={cn("folio-scroll-reveal", className)}
    >
      {children}
    </div>
  );
}
