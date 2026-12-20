"use client";

import * as React from "react";
import Image from "next/image";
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
 * The official folionz logo tile floating above its own shadow, with gentle
 * cursor perspective and viewport-aware rAF pausing.
 */
export function HeroLogoCenterpiece({
  className,
  variant = "hero",
}: HeroLogoCenterpieceProps) {
  const stageRef = React.useRef<HTMLDivElement | null>(null);
  const rigRef = React.useRef<HTMLDivElement | null>(null);
  const shadowRef = React.useRef<HTMLDivElement | null>(null);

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

    // The shadow stays on the ground, narrowing and fading as the tile lifts
    const shadow = shadowRef.current;
    if (shadow) {
      const lift = Math.max(
        0,
        Math.min(1, (pose.translateZ - pose.translateY + 4) / 16)
      );
      shadow.style.transform = `translate3d(${(-pose.rotateY * 1.8).toFixed(2)}px, 0, 0) scaleX(${(1 - lift * 0.07).toFixed(4)})`;
      shadow.style.opacity = (1 - lift * 0.2).toFixed(3);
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
      aria-label="folionz logo"
      className={cn(
        "folio-hero-stage relative mx-auto flex select-none items-center justify-center",
        variant === "auth"
          ? "h-[clamp(192px,31vh,316px)] w-[clamp(192px,31vh,316px)]"
          : "h-[224px] w-[224px] sm:h-[176px] sm:w-[176px] md:h-[264px] md:w-[264px] lg:h-[460px] lg:w-[460px]",
        className
      )}
    >
      <div className="folio-hero-float-entrance relative flex items-center justify-center">
        <div
          ref={shadowRef}
          aria-hidden="true"
          className="folio-hero-ground-shadow pointer-events-none absolute inset-x-[8%] -bottom-[15%] h-[18%] rounded-full"
        />
        <div
          ref={rigRef}
          className={cn(
            "folio-hero-rig relative will-change-transform",
            variant === "auth"
              ? "h-[clamp(136px,22vh,224px)] w-[clamp(136px,22vh,224px)]"
              : "h-[160px] w-[160px] sm:h-[144px] sm:w-[144px] md:h-[224px] md:w-[224px] lg:h-[304px] lg:w-[304px]"
          )}
        >
          <div className="folio-hero-tile h-full w-full overflow-hidden">
            <Image
              src="/icons/folionz-splash-logo.png"
              alt=""
              width={512}
              height={512}
              priority
              unoptimized
              draggable={false}
              className="h-full w-full scale-[1.03]"
            />
          </div>
        </div>
      </div>
    </div>
  );
}
