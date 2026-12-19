"use client";

import * as React from "react";
import {
  HERO_LOGO_SPRING,
  RESTING_HERO_POSE,
  computeHeroLogoTargetPose,
  createInitialHeroSpringState,
  normalizePointerInRect,
  stepHeroSpringState,
  type HeroLogoPose,
  type HeroPointerVector,
} from "@/lib/ui/hero-logo-motion";
import { prefersReducedMotion } from "@/lib/ui/motion";
import { cn } from "@/lib/utils";

export interface HeroLogoCenterpieceProps {
  className?: string;
  /** "hero" scales generously for landing pages; "auth" uses viewport-height-safe sizing for split-screen desktop login. */
  variant?: "hero" | "auth";
}

/**
 * Exact sub-pixel traced vector paths extracted directly from the official
 * `public/folion-logo.png` (256x256 coordinate space).
 *
 * Preserves every curved shoulder, diagonal isometric spine, top-right corner
 * radius, concave F-notch, and lower lobe of the official mark,
 * separated into three true Z-axis 3D folio planes floating freely in open
 * space with zero square border box. The rear pages stop behind the page in
 * front, so the F-notch stays open as it does in the logo.
 */
const PAGE_1_BACK_PATH =
  "M 33 96 C 33 69 44 55 68 47.5 L 149 19 C 158 15.8 164 19.5 164 28.5 L 164 100 L 90 140 L 56 204 L 38 192.5 C 34.4 190 33 187.2 33 182.5 Z";

const PAGE_2_MID_PATH =
  "M 53 108 C 53 84 64 72 89 65.5 L 189 40.5 C 197.8 38.3 202 42.2 202 51 L 202 108 L 110 150 L 86 224 L 58 205.5 C 54.4 203.1 53 200.2 53 195.5 Z";

const PAGE_3_FRONT_F_PATH =
  "M 84 136 C 84 108 96 95 124 89 L 211 69.5 C 218.5 67.8 222 71.2 222 79 L 222 108 C 222 119 214.5 125 202 127.4 L 166 133.5 C 144 137 133 144 133 164 L 133 206 L 97 231 C 89.2 236 84 231.5 84 222 Z";

const PAGE_3_LOWER_LOBE_PATH =
  "M 132.5 161 C 136.5 156 143 153.5 151 152 L 188 145.5 C 194.2 144.4 197 147.8 197 154 L 197 168 C 197 183 186 192 164 195.5 L 143 199.5 C 138.2 200.5 135 202.5 132.5 206 Z";

type MarkPage = "p1" | "p2" | "p3" | "lobe";

/** Page fill sampled from the official logo, running top-left to bottom-right. */
function MarkGradient({ id, page }: { id: string; page: MarkPage }) {
  return (
    <linearGradient id={id} x1="18%" y1="12%" x2="80%" y2="92%">
      <stop offset="0%" stopColor={`var(--folio-mark-${page}-top)`} />
      <stop offset="55%" stopColor={`var(--folio-mark-${page}-mid)`} />
      <stop offset="100%" stopColor={`var(--folio-mark-${page}-bot)`} />
    </linearGradient>
  );
}

/**
 * The official three-page folionz emblem, filled in the colours of the logo,
 * with gentle cursor perspective and viewport-aware rAF pausing.
 */
export function HeroLogoCenterpiece({
  className,
  variant = "hero",
}: HeroLogoCenterpieceProps) {
  const uid = React.useId().replace(/:/g, "");
  const stageRef = React.useRef<HTMLDivElement | null>(null);
  const rigRef = React.useRef<HTMLDivElement | null>(null);

  const pointerRef = React.useRef<HeroPointerVector>({
    nx: 0,
    ny: 0,
    active: false,
  });
  const springRef = React.useRef(createInitialHeroSpringState());
  const inViewportRef = React.useRef(true);
  const tabVisibleRef = React.useRef(true);
  const rafIdRef = React.useRef<number | null>(null);
  const lastFrameTimeRef = React.useRef<number | null>(null);
  const startTimeRef = React.useRef<number | null>(null);

  const applyPoseToDom = React.useCallback((pose: HeroLogoPose) => {
    const rig = rigRef.current;
    if (rig) {
      rig.style.transform = `perspective(1200px) translate3d(${pose.translateX.toFixed(2)}px, ${pose.translateY.toFixed(2)}px, ${pose.translateZ.toFixed(2)}px) rotateX(${pose.rotateX.toFixed(3)}deg) rotateY(${pose.rotateY.toFixed(3)}deg)`;
    }

  }, []);

  React.useEffect(() => {
    if (typeof window === "undefined") return;

    const reduced = prefersReducedMotion();
    applyPoseToDom(RESTING_HERO_POSE);
    if (reduced) {
      return;
    }

    const stopLoop = () => {
      if (rafIdRef.current !== null) {
        window.cancelAnimationFrame(rafIdRef.current);
        rafIdRef.current = null;
      }
      lastFrameTimeRef.current = null;
    };

    const tick = (now: number) => {
      if (!inViewportRef.current || !tabVisibleRef.current) {
        stopLoop();
        return;
      }

      if (startTimeRef.current === null) {
        startTimeRef.current = now;
      }
      const dtSec =
        lastFrameTimeRef.current === null
          ? 1 / 60
          : (now - lastFrameTimeRef.current) / 1000;
      lastFrameTimeRef.current = now;

      const elapsedSec = (now - startTimeRef.current) / 1000;
      const targetPose = computeHeroLogoTargetPose(
        pointerRef.current,
        elapsedSec,
        { enableAmbient: true }
      );
      const nextPose = stepHeroSpringState(
        springRef.current,
        targetPose,
        dtSec,
        HERO_LOGO_SPRING
      );

      applyPoseToDom(nextPose);
      rafIdRef.current = window.requestAnimationFrame(tick);
    };

    const startLoop = () => {
      if (rafIdRef.current !== null) return;
      if (!inViewportRef.current || !tabVisibleRef.current) return;
      rafIdRef.current = window.requestAnimationFrame(tick);
    };

    const stage = stageRef.current;
    let observer: IntersectionObserver | null = null;
    if (stage && typeof IntersectionObserver !== "undefined") {
      observer = new IntersectionObserver(
        (entries) => {
          const visible = entries.some((entry) => entry.isIntersecting);
          inViewportRef.current = visible;
          if (visible) {
            startLoop();
          } else {
            pointerRef.current = { nx: 0, ny: 0, active: false };
            stopLoop();
          }
        },
        { threshold: 0.05 }
      );
      observer.observe(stage);
    }

    const handleVisibilityChange = () => {
      tabVisibleRef.current = document.visibilityState === "visible";
      if (tabVisibleRef.current) {
        startLoop();
      } else {
        stopLoop();
      }
    };

    const mediaQuery =
      typeof window.matchMedia === "function"
        ? window.matchMedia("(prefers-reduced-motion: reduce)")
        : null;
    const handleReducedMotionChange = () => {
      if (mediaQuery?.matches) {
        pointerRef.current = { nx: 0, ny: 0, active: false };
        stopLoop();
        applyPoseToDom(RESTING_HERO_POSE);
      } else {
        startLoop();
      }
    };

    document.addEventListener("visibilitychange", handleVisibilityChange);
    mediaQuery?.addEventListener("change", handleReducedMotionChange);
    startLoop();

    return () => {
      stopLoop();
      observer?.disconnect();
      document.removeEventListener("visibilitychange", handleVisibilityChange);
      mediaQuery?.removeEventListener("change", handleReducedMotionChange);
    };
  }, [applyPoseToDom]);

  const handlePointerMove = (event: React.PointerEvent<HTMLDivElement>) => {
    if (event.pointerType === "touch") return;
    if (prefersReducedMotion()) return;
    const stage = stageRef.current;
    if (!stage) return;
    const rect = stage.getBoundingClientRect();
    const { nx, ny } = normalizePointerInRect(
      event.clientX,
      event.clientY,
      rect
    );
    pointerRef.current = { nx, ny, active: true };
  };

  const handlePointerLeave = () => {
    pointerRef.current = { nx: 0, ny: 0, active: false };
  };

  return (
    <div
      ref={stageRef}
      onPointerMove={handlePointerMove}
      onPointerLeave={handlePointerLeave}
      role="img"
      aria-label="folionz official three-page folded emblem"
      className={cn(
        "folio-hero-stage relative mx-auto flex select-none items-center justify-center",
        variant === "auth"
          ? "h-[clamp(192px,31vh,316px)] w-[clamp(192px,31vh,316px)]"
          : "h-[224px] w-[224px] sm:h-[360px] sm:w-[360px] lg:h-[460px] lg:w-[460px]",
        className
      )}
    >
      {/* Entrance Wrapper: choreographed rise & depth settle */}
      <div className="folio-hero-float-entrance relative flex items-center justify-center">
        {/* Interactive 3D Perspective Rig (True Z-separated official 3-page planes) */}
        <div
          ref={rigRef}
          className={cn(
            "folio-hero-rig relative will-change-transform",
            variant === "auth"
              ? "h-[clamp(160px,26vh,268px)] w-[clamp(160px,26vh,268px)]"
              : "h-[192px] w-[192px] sm:h-[310px] sm:w-[310px] lg:h-[388px] lg:w-[388px]"
          )}
        >
          {/* Plane 1: Back Folded Folio Page (deepest Z-plane) */}
          <svg
            aria-hidden="true"
            viewBox="0 0 256 256"
            className="folio-mark-layer folio-mark-layer-back pointer-events-none absolute inset-0 h-full w-full overflow-visible"
          >
            <defs>
              <MarkGradient id={`${uid}-p1`} page="p1" />
            </defs>
            <path
              d={PAGE_1_BACK_PATH}
              fill={`url(#${uid}-p1)`}
              stroke="var(--folio-mark-p1-edge)"
              strokeWidth="1"
            />
          </svg>

          {/* Plane 2: Middle Folded Folio Page (mid Z-plane) */}
          <svg
            aria-hidden="true"
            viewBox="0 0 256 256"
            className="folio-mark-layer folio-mark-layer-mid pointer-events-none absolute inset-0 h-full w-full overflow-visible"
          >
            <defs>
              <MarkGradient id={`${uid}-p2`} page="p2" />
            </defs>
            <path
              d={PAGE_2_MID_PATH}
              fill={`url(#${uid}-p2)`}
              stroke="var(--folio-mark-p2-edge)"
              strokeWidth="1"
            />
          </svg>

          {/* Plane 3: Front Sculptural "F" Folio Page + Lobe (foreground Z-plane) */}
          <div className="folio-mark-layer folio-mark-layer-front pointer-events-none absolute inset-0 h-full w-full">
            <svg
              aria-hidden="true"
              viewBox="0 0 256 256"
              className="h-full w-full overflow-visible"
            >
              <defs>
                <MarkGradient id={`${uid}-p3`} page="p3" />
                <MarkGradient id={`${uid}-lobe`} page="lobe" />
              </defs>

              {/* Lower tucked crossbar lobe */}
              <path
                d={PAGE_3_LOWER_LOBE_PATH}
                fill={`url(#${uid}-lobe)`}
                stroke="var(--folio-mark-p3-edge)"
                strokeWidth="0.9"
              />

              {/* Primary sweeping "F" front page */}
              <path
                d={PAGE_3_FRONT_F_PATH}
                fill={`url(#${uid}-p3)`}
                stroke="var(--folio-mark-p3-edge)"
                strokeWidth="1"
              />

            </svg>
          </div>
        </div>
      </div>
    </div>
  );
}
