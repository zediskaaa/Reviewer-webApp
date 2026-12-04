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
}

/**
 * Dimensional, editorial centerpiece framing the exact official folionz brand
 * emblem (`public/folion-logo.png`).
 *
 * Strictly preserves the original logo symbol, proportions, and colors while
 * presenting it as a sculpted layered product object: a canted lavender archival
 * folio backplate in Z-depth, machined extrusion edges, an optical beveled
 * plinth, critically-damped cursor-reactive perspective, directional studio
 * lighting, and off-screen rAF pausing.
 */
export function HeroLogoCenterpiece({ className }: HeroLogoCenterpieceProps) {
  const stageRef = React.useRef<HTMLDivElement | null>(null);
  const rigRef = React.useRef<HTMLDivElement | null>(null);
  const auraRef = React.useRef<HTMLDivElement | null>(null);
  const shadowRef = React.useRef<HTMLDivElement | null>(null);
  const sheenRef = React.useRef<HTMLDivElement | null>(null);
  const rimRef = React.useRef<HTMLDivElement | null>(null);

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
      rig.style.transform = `perspective(1150px) translate3d(${pose.translateX.toFixed(2)}px, ${pose.translateY.toFixed(2)}px, ${pose.translateZ.toFixed(2)}px) rotateX(${pose.rotateX.toFixed(3)}deg) rotateY(${pose.rotateY.toFixed(3)}deg)`;
    }

    const aura = auraRef.current;
    if (aura) {
      const auraX = (-pose.rotateY * 2.1).toFixed(2);
      const auraY = (pose.rotateX * 2.1 + pose.translateY * 0.45).toFixed(2);
      const auraScale = (1 + pose.translateZ * 0.0045).toFixed(4);
      aura.style.transform = `translate3d(${auraX}px, ${auraY}px, 0) scale(${auraScale})`;
    }

    const shadow = shadowRef.current;
    if (shadow) {
      const shadowX = (-pose.rotateY * 1.6).toFixed(2);
      const liftRatio = Math.max(
        0,
        Math.min(1, (pose.translateZ - pose.translateY + 4) / 16)
      );
      const shadowScale = (1 - liftRatio * 0.06).toFixed(4);
      const shadowOpacity = (0.94 - liftRatio * 0.16).toFixed(3);
      shadow.style.transform = `translate3d(${shadowX}px, 0, 0) scaleX(${shadowScale})`;
      shadow.style.opacity = shadowOpacity;
    }

    const sheen = sheenRef.current;
    if (sheen) {
      sheen.style.setProperty("--hero-light-x", `${pose.lightX.toFixed(1)}%`);
      sheen.style.setProperty("--hero-light-y", `${pose.lightY.toFixed(1)}%`);
      sheen.style.setProperty(
        "--hero-sheen-opacity",
        pose.sheenIntensity.toFixed(3)
      );
    }

    const rim = rimRef.current;
    if (rim) {
      rim.style.setProperty("--hero-rim-angle", `${pose.rimAngle.toFixed(1)}deg`);
      rim.style.setProperty(
        "--hero-rim-opacity",
        (0.45 + pose.sheenIntensity * 0.55).toFixed(3)
      );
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
      aria-label="folionz official brand emblem showcase"
      className={cn(
        "folio-hero-stage relative mx-auto flex h-[320px] w-[320px] select-none items-center justify-center sm:h-[390px] sm:w-[390px] lg:h-[440px] lg:w-[440px]",
        className
      )}
    >
      {/* Layer 0: Soft Calibrated Lavender Ambient Atmosphere */}
      <div
        aria-hidden="true"
        className="folio-hero-aura-enter pointer-events-none absolute inset-2"
      >
        <div
          ref={auraRef}
          className="folio-hero-aura h-full w-full rounded-full will-change-transform"
        />
      </div>

      {/* Layer 1: Quiet Editorial Registration Hairline */}
      <div
        aria-hidden="true"
        className="folio-hero-ring pointer-events-none absolute inset-6 rounded-full border border-[var(--landing-border)]"
      />

      {/* Layer 2: Grounded Natural Contact & Ambient Shadow */}
      <div
        aria-hidden="true"
        className="folio-hero-shadow-enter pointer-events-none absolute bottom-5 sm:bottom-8 flex w-[186px] sm:w-[232px] justify-center"
      >
        <div
          ref={shadowRef}
          className="folio-hero-contact-shadow h-10 w-full rounded-full will-change-[transform,opacity]"
        />
      </div>

      {/* Entrance Wrapper: choreographed depth & gentle editorial cant */}
      <div className="folio-hero-entrance relative flex items-center justify-center">
        {/* Interactive 3D Perspective Rig (GPU-accelerated spring-interpolated tilt + ambient breath) */}
        <div
          ref={rigRef}
          className="folio-hero-rig relative h-[214px] w-[214px] sm:h-[252px] sm:w-[252px] will-change-transform"
        >
          {/* Layer 2.5: Sculpted Lavender Archival Backplate (layered folio depth in Z-space) */}
          <span
            aria-hidden="true"
            className="folio-hero-backplate pointer-events-none absolute inset-0 rounded-[46px] sm:rounded-[52px]"
          />

          {/* Layer 3: Precision Extrusion Chassis (physical edge thickness in 3D space) */}
          <span
            aria-hidden="true"
            className="folio-hero-extrusion folio-hero-extrusion-4 pointer-events-none absolute inset-0 rounded-[46px] sm:rounded-[52px]"
          />
          <span
            aria-hidden="true"
            className="folio-hero-extrusion folio-hero-extrusion-3 pointer-events-none absolute inset-0 rounded-[46px] sm:rounded-[52px]"
          />
          <span
            aria-hidden="true"
            className="folio-hero-extrusion folio-hero-extrusion-2 pointer-events-none absolute inset-0 rounded-[46px] sm:rounded-[52px]"
          />
          <span
            aria-hidden="true"
            className="folio-hero-extrusion folio-hero-extrusion-1 pointer-events-none absolute inset-0 rounded-[46px] sm:rounded-[52px]"
          />

          {/* Layer 4: Optical Gallery Plinth housing the exact unmodified official folion-logo.png */}
          <div className="folio-hero-plinth relative flex h-full w-full items-center justify-center rounded-[46px] sm:rounded-[52px] p-[14px] sm:p-[16px]">
            {/* Directional Fresnel Rim Highlight */}
            <div
              ref={rimRef}
              aria-hidden="true"
              className="folio-hero-rim pointer-events-none absolute inset-0 rounded-[46px] sm:rounded-[52px]"
            />

            {/* Architectural Material Micro-Grain */}
            <div
              aria-hidden="true"
              className="folio-hero-grain pointer-events-none absolute inset-[1px] rounded-[45px] sm:rounded-[51px]"
            />

            {/* Elevated Inner Aperture framing the official folion-logo.png faithfully */}
            <div className="folio-hero-aperture relative h-full w-full overflow-hidden rounded-[34px] sm:rounded-[38px]">
              <Image
                src="/folion-logo.png"
                alt="folionz official logo"
                width={256}
                height={256}
                priority
                draggable={false}
                sizes="(max-width: 640px) 186px, 220px"
                className="h-full w-full object-cover select-none"
              />

              {/* Subtle Directional Specular Sheen */}
              <div
                ref={sheenRef}
                aria-hidden="true"
                className="folio-hero-sheen pointer-events-none absolute inset-0 rounded-[34px] sm:rounded-[38px]"
              />

              {/* Single Choreographed Studio Light Sweep on entry */}
              <div
                aria-hidden="true"
                className="folio-hero-light-sweep pointer-events-none absolute inset-0 rounded-[34px] sm:rounded-[38px]"
              />

              {/* Precision Inner Optical Bezel */}
              <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-0 rounded-[34px] sm:rounded-[38px] ring-1 ring-inset ring-white/28 dark:ring-white/20"
              />
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
