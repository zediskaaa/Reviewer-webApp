"use client";

import * as React from "react";
import { cn } from "@/lib/utils";

export type FolionIconProps = React.SVGProps<SVGSVGElement>;

export type FolionIconComponent = React.ComponentType<FolionIconProps>;

/**
 * Shared semantic container tints for Folion's custom feature & status icons.
 * Balanced for WCAG AA contrast in both Light and Dark themes.
 */
export const FOLION_ICON_BADGE_TONES = {
  subjects: "bg-brand-soft text-brand-text",
  reviewers:
    "bg-indigo-500/12 text-indigo-600 dark:bg-indigo-400/16 dark:text-indigo-300",
  questions:
    "bg-sky-500/12 text-sky-600 dark:bg-sky-400/16 dark:text-sky-300",
  quiz: "bg-emerald-500/12 text-emerald-600 dark:bg-emerald-400/16 dark:text-emerald-300",
  flashcards: "bg-brand-soft text-brand-text",
  mistakes: "bg-highlight-soft text-highlight-text",
  bookmarks:
    "bg-fuchsia-500/12 text-fuchsia-600 dark:bg-fuchsia-400/16 dark:text-fuchsia-300",
  warning: "bg-highlight-soft text-highlight-text",
  discard: "bg-destructive-soft text-destructive-text",
  delete: "bg-destructive-soft text-destructive-text",
  success: "bg-success-soft text-success-text",
  error: "bg-destructive-soft text-destructive-text",
  unsaved:
    "bg-indigo-500/12 text-indigo-600 dark:bg-indigo-400/16 dark:text-indigo-300",
} as const;

export type FolionIconTone = keyof typeof FOLION_ICON_BADGE_TONES;

const BASE_SVG_CLASS = "shrink-0 overflow-visible";

/**
 * Overview — Asymmetric bento dashboard tiles echoing Folion's layout geometry.
 */
export function OverviewIcon({ className, ...props }: FolionIconProps) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.7}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      className={cn(BASE_SVG_CLASS, className)}
      {...props}
    >
      <rect
        x="3.2"
        y="3.5"
        width="17.6"
        height="6.2"
        rx="2.1"
        fill="currentColor"
        fillOpacity="0.22"
        className="transition-transform duration-200 ease-out group-hover:-translate-y-[0.6px] motion-reduce:transform-none"
      />
      <rect
        x="3.2"
        y="12.2"
        width="9.4"
        height="8.3"
        rx="2.1"
        fill="currentColor"
        fillOpacity="0.14"
        className="transition-transform duration-200 ease-out group-hover:-translate-x-[0.5px] motion-reduce:transform-none"
      />
      <rect
        x="14.6"
        y="12.2"
        width="6.2"
        height="8.3"
        rx="2.1"
        fill="currentColor"
        fillOpacity="0.34"
        className="transition-transform duration-200 ease-out group-hover:translate-x-[0.5px] group-hover:translate-y-[0.5px] motion-reduce:transform-none"
      />
    </svg>
  );
}

/**
 * Subjects — Stylized cluster of organized isometric learning modules.
 */
export function SubjectsIcon({ className, ...props }: FolionIconProps) {
  const gradId = React.useId();

  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.45}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      className={cn(BASE_SVG_CLASS, className)}
      {...props}
    >
      <defs>
        <linearGradient id={gradId} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor="currentColor" stopOpacity="0.48" />
          <stop offset="100%" stopColor="currentColor" stopOpacity="0.18" />
        </linearGradient>
      </defs>

      {/* Top-right floating module */}
      <g className="transition-transform duration-200 ease-out group-hover:-translate-y-[1.1px] group-hover:translate-x-[0.7px] motion-reduce:transform-none">
        <path
          d="M15.4 2.8 L19.8 5.2 L15.4 7.6 L11 5.2 Z"
          fill="currentColor"
          fillOpacity="0.46"
        />
        <path
          d="M11 5.2 V10 L15.4 12.4 V7.6 Z"
          fill={`url(#${gradId})`}
        />
        <path
          d="M19.8 5.2 V10 L15.4 12.4 V7.6 Z"
          fill="currentColor"
          fillOpacity="0.16"
        />
      </g>

      {/* Left organized module */}
      <g className="transition-transform duration-200 ease-out group-hover:-translate-x-[0.6px] motion-reduce:transform-none">
        <path
          d="M7.6 7.4 L11.8 9.7 L7.6 12 L3.4 9.7 Z"
          fill="currentColor"
          fillOpacity="0.34"
        />
        <path
          d="M3.4 9.7 V14.6 L7.6 16.9 V12 Z"
          fill="currentColor"
          fillOpacity="0.22"
        />
        <path
          d="M11.8 9.7 V14.6 L7.6 16.9 V12 Z"
          fill="currentColor"
          fillOpacity="0.12"
        />
      </g>

      {/* Lower-right anchor module */}
      <g className="transition-transform duration-200 ease-out group-hover:translate-y-[0.6px] motion-reduce:transform-none">
        <path
          d="M15.4 12.8 L19.8 15.1 L15.4 17.4 L11 15.1 Z"
          fill="currentColor"
          fillOpacity="0.38"
        />
        <path
          d="M11 15.1 V19.3 L15.4 21.5 V17.4 Z"
          fill="currentColor"
          fillOpacity="0.24"
        />
        <path
          d="M19.8 15.1 V19.3 L15.4 21.5 V17.4 Z"
          fill="currentColor"
          fillOpacity="0.14"
        />
        <circle
          cx="13.2"
          cy="18.3"
          r="0.7"
          fill="currentColor"
          stroke="none"
        />
      </g>
    </svg>
  );
}

/**
 * Reviewers — Layered study sheets with distinctive annotation stylus.
 */
export function ReviewersIcon({ className, ...props }: FolionIconProps) {
  const gradId = React.useId();

  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.6}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      className={cn(BASE_SVG_CLASS, className)}
      {...props}
    >
      <defs>
        <linearGradient id={gradId} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor="currentColor" stopOpacity="0.36" />
          <stop offset="100%" stopColor="currentColor" stopOpacity="0.14" />
        </linearGradient>
      </defs>

      {/* Offset back study sheet */}
      <rect
        x="7.4"
        y="3.4"
        width="11.2"
        height="15.2"
        rx="2.6"
        transform="rotate(7 13 11)"
        fill="currentColor"
        fillOpacity="0.15"
        strokeOpacity="0.45"
        className="origin-center transition-transform duration-200 ease-out group-hover:translate-x-[0.8px] group-hover:-translate-y-[0.5px] motion-reduce:transform-none"
      />

      {/* Primary study sheet */}
      <g className="origin-center transition-transform duration-200 ease-out group-hover:-translate-y-[0.5px] motion-reduce:transform-none">
        <rect
          x="4.2"
          y="4.4"
          width="11.8"
          height="15.6"
          rx="2.6"
          transform="rotate(-4 10.1 12.2)"
          fill={`url(#${gradId})`}
        />
        <path d="M7.3 8.9 L12.5 8.5" strokeWidth={1.7} />
        <path d="M7.5 12.1 L12.7 11.7" strokeWidth={1.7} />
        <path d="M7.8 15.3 L10.7 15.1" strokeWidth={1.7} />
      </g>

      {/* Angled annotation stylus */}
      <g className="transition-transform duration-200 ease-out group-hover:translate-x-[1px] group-hover:-translate-y-[1px] motion-reduce:transform-none">
        <path
          d="M14.2 17.5 L19.1 12.6 C19.5 12.2 20.2 12.2 20.6 12.6 L21.1 13.1 C21.5 13.5 21.5 14.2 21.1 14.6 L16.2 19.5 L13.2 20.5 L14.2 17.5 Z"
          fill="currentColor"
          fillOpacity="0.88"
        />
      </g>
    </svg>
  );
}

/**
 * Questions — Sculpted question symbol integrated inside a geometric reticle frame.
 */
export function QuestionsIcon({ className, ...props }: FolionIconProps) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.65}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      className={cn(BASE_SVG_CLASS, className)}
      {...props}
    >
      {/* Geometric hexagonal reticle frame */}
      <g className="origin-center transition-transform duration-200 ease-out group-hover:scale-[1.04] motion-reduce:transform-none">
        <path
          d="M12 2.6 L19.6 7 V17 L12 21.4 L4.4 17 V7 Z"
          fill="currentColor"
          fillOpacity="0.16"
        />
        <path d="M2.6 12 H5.1" strokeWidth={1.6} />
        <path d="M18.9 12 H21.4" strokeWidth={1.6} />
      </g>

      {/* Sculpted question glyph */}
      <g className="origin-center transition-transform duration-200 ease-out group-hover:-translate-y-[0.7px] motion-reduce:transform-none">
        <path
          d="M9.6 9.3 C9.6 7.8 10.6 6.8 12.1 6.8 C13.5 6.8 14.5 7.7 14.5 8.9 C14.5 10.1 13.6 10.7 12.7 11.3 C12.1 11.7 12 12.2 12 13.1"
          strokeWidth={1.9}
        />
        <circle cx="12" cy="16.4" r="1.15" fill="currentColor" stroke="none" />
      </g>
    </svg>
  );
}

/**
 * Practice Quiz — Custom assessment board combining answer checks and progress bars.
 */
export function PracticeQuizIcon({ className, ...props }: FolionIconProps) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.6}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      className={cn(BASE_SVG_CLASS, className)}
      {...props}
    >
      {/* Rounded assessment frame */}
      <rect
        x="4"
        y="3"
        width="16"
        height="18"
        rx="4"
        fill="currentColor"
        fillOpacity="0.14"
      />

      {/* Row 1 */}
      <rect
        x="7.3"
        y="6.8"
        width="2.7"
        height="2.7"
        rx="0.7"
        fill="currentColor"
        fillOpacity="0.34"
        stroke="none"
      />
      <path d="M12.2 8.15 H16.6" strokeOpacity="0.7" />

      {/* Row 2 (Active checked selection) */}
      <g className="origin-center transition-transform duration-200 ease-out group-hover:scale-[1.06] motion-reduce:transform-none">
        <rect
          x="6.9"
          y="10.4"
          width="3.5"
          height="3.5"
          rx="0.95"
          fill="currentColor"
          fillOpacity="0.28"
          strokeWidth={1.4}
        />
        <path d="M7.9 12.15 L8.65 12.9 L10.2 11.2" strokeWidth={1.65} />
        <path
          d="M12.2 12.15 H16.8"
          strokeWidth={1.85}
          className="transition-transform duration-200 ease-out group-hover:translate-x-[0.5px] motion-reduce:transform-none"
        />
      </g>

      {/* Row 3 */}
      <rect
        x="7.3"
        y="15.2"
        width="2.7"
        height="2.7"
        rx="0.7"
        fill="currentColor"
        fillOpacity="0.34"
        stroke="none"
      />
      <path d="M12.2 16.55 H15.4" strokeOpacity="0.7" />
    </svg>
  );
}

/**
 * Flashcards — Overlapping study cards with a subtle curved flipping motion.
 */
export function FlashcardsIcon({ className, ...props }: FolionIconProps) {
  const gradId = React.useId();

  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.6}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      className={cn(BASE_SVG_CLASS, className)}
      {...props}
    >
      <defs>
        <linearGradient id={gradId} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor="currentColor" stopOpacity="0.42" />
          <stop offset="100%" stopColor="currentColor" stopOpacity="0.18" />
        </linearGradient>
      </defs>

      {/* Back fanned card */}
      <rect
        x="8.2"
        y="3.8"
        width="10.6"
        height="13.8"
        rx="2.6"
        transform="rotate(12 13.5 10.7)"
        fill="currentColor"
        fillOpacity="0.16"
        strokeOpacity="0.5"
        className="origin-center transition-transform duration-200 ease-out group-hover:translate-x-[1.1px] group-hover:-translate-y-[0.7px] group-hover:rotate-[5deg] motion-reduce:transform-none"
      />

      {/* Front active card */}
      <g className="origin-center transition-transform duration-200 ease-out group-hover:-translate-x-[0.5px] group-hover:-rotate-[2deg] motion-reduce:transform-none">
        <rect
          x="4.2"
          y="4.8"
          width="11"
          height="14.4"
          rx="2.6"
          transform="rotate(-7 9.7 12)"
          fill={`url(#${gradId})`}
        />
        <path d="M7.3 9.5 L12.1 8.9" strokeWidth={1.65} />
        <path d="M7.7 12.6 L11.4 12.1" strokeWidth={1.65} />
      </g>

      {/* Curved flip arrow */}
      <g className="origin-center transition-transform duration-200 ease-out group-hover:translate-x-[0.8px] group-hover:-translate-y-[0.8px] motion-reduce:transform-none">
        <path
          d="M12.8 18.7 C16 19.3 19.1 17.6 19.9 14.3"
          strokeWidth={1.75}
        />
        <path d="M17.8 15.2 L20.1 13.5 L21.4 16" strokeWidth={1.75} />
      </g>
    </svg>
  );
}

/**
 * Mistakes — Creative circular correction & retry arc framing an improvement checkmark.
 */
export function MistakesIcon({ className, ...props }: FolionIconProps) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.75}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      className={cn(BASE_SVG_CLASS, className)}
      {...props}
    >
      {/* Subtle circular badge surface */}
      <circle
        cx="12"
        cy="12.2"
        r="7.8"
        fill="currentColor"
        fillOpacity="0.14"
        stroke="none"
      />

      {/* Open circular correction loop + arrowhead */}
      <g className="origin-center transition-transform duration-250 ease-out group-hover:rotate-[14deg] motion-reduce:transform-none">
        <path d="M19.3 13.6 A7.6 7.6 0 1 1 17.1 6.3" />
        <path d="M17.6 3.5 V7.1 H14" />
      </g>

      {/* Inner mastery checkmark */}
      <path
        d="M9.1 12.5 L11.1 14.5 L15.2 10.1"
        strokeWidth={1.9}
        className="origin-center transition-transform duration-200 ease-out group-hover:scale-[1.08] motion-reduce:transform-none"
      />
    </svg>
  );
}

/**
 * Bookmarks — Layered folded ribbon with tucked saved collection sheet.
 */
export function BookmarksIcon({ className, ...props }: FolionIconProps) {
  const gradId = React.useId();

  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.6}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      className={cn(BASE_SVG_CLASS, className)}
      {...props}
    >
      <defs>
        <linearGradient id={gradId} x1="0" y1="0" x2="0.4" y2="1">
          <stop offset="0%" stopColor="currentColor" stopOpacity="0.46" />
          <stop offset="100%" stopColor="currentColor" stopOpacity="0.18" />
        </linearGradient>
      </defs>

      {/* Secondary tucked saved ribbon */}
      <path
        d="M10.4 4.5 H17.4 C18 4.5 18.5 5 18.5 5.6 V19.5 L14.4 16.9 L10.4 19.5 Z"
        transform="rotate(9 14.4 12)"
        fill="currentColor"
        fillOpacity="0.16"
        strokeOpacity="0.45"
        className="origin-center transition-transform duration-200 ease-out group-hover:translate-x-[0.8px] group-hover:rotate-[4deg] motion-reduce:transform-none"
      />

      {/* Primary folded ribbon */}
      <g className="transition-transform duration-200 ease-out group-hover:-translate-y-[1px] motion-reduce:transform-none">
        <path
          d="M5.6 4.4 C5.6 3.7 6.1 3.2 6.8 3.2 H14.8 C15.5 3.2 16 3.7 16 4.4 V20.4 L10.8 17 L5.6 20.4 Z"
          fill={`url(#${gradId})`}
        />
        <path d="M8.5 7.4 H13.1" strokeWidth={1.65} />
        <path d="M8.5 10.3 H11.8" strokeWidth={1.65} />
      </g>
    </svg>
  );
}

/**
 * Warning — Geometric hexagonal shield framing a beacon diamond core.
 */
export function WarningIcon({ className, ...props }: FolionIconProps) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.65}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      className={cn(BASE_SVG_CLASS, className)}
      {...props}
    >
      <path
        d="M12 2.7 L19.5 7.1 V16.9 L12 21.3 L4.5 16.9 V7.1 Z"
        fill="currentColor"
        fillOpacity="0.16"
      />
      <path d="M7.3 9.4 V14.6" strokeOpacity="0.65" />
      <path d="M16.7 9.4 V14.6" strokeOpacity="0.65" />
      <path
        d="M12 6.8 L14 12 L12 17.2 L10 12 Z"
        fill="currentColor"
        fillOpacity="0.88"
        stroke="none"
      />
    </svg>
  );
}

/**
 * Discard — Layered draft sheet paired with a crisp circular cancel badge.
 */
export function DiscardIcon({ className, ...props }: FolionIconProps) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.6}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      className={cn(BASE_SVG_CLASS, className)}
      {...props}
    >
      {/* Back draft layer */}
      <rect
        x="4"
        y="3.6"
        width="10.8"
        height="14.2"
        rx="2.4"
        transform="rotate(-7 9.4 10.7)"
        fill="currentColor"
        fillOpacity="0.16"
        strokeOpacity="0.45"
      />
      {/* Front draft sheet */}
      <rect
        x="6.4"
        y="4.2"
        width="11"
        height="14.6"
        rx="2.4"
        fill="currentColor"
        fillOpacity="0.28"
      />
      <path d="M9.4 8.4 H14.4" strokeWidth={1.65} />
      <path d="M9.4 11.4 H12.6" strokeWidth={1.65} />

      {/* Circular discard X badge */}
      <circle
        cx="16.6"
        cy="16.6"
        r="4.7"
        fill="currentColor"
        fillOpacity="0.18"
        strokeWidth={1.65}
      />
      <path d="M14.9 14.9 L18.3 18.3" strokeWidth={1.85} />
      <path d="M18.3 14.9 L14.9 18.3" strokeWidth={1.85} />
    </svg>
  );
}

/**
 * Delete — Isometric geometric removal box with floating lid and X face.
 */
export function DeleteIcon({ className, ...props }: FolionIconProps) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.55}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      className={cn(BASE_SVG_CLASS, className)}
      {...props}
    >
      {/* Floating diamond lid */}
      <path
        d="M12 2.8 L16.2 5.1 L12 7.4 L7.8 5.1 Z"
        fill="currentColor"
        fillOpacity="0.52"
        className="transition-transform duration-200 ease-out group-hover:-translate-y-[1.2px] motion-reduce:transform-none"
      />

      {/* Isometric container body */}
      <path
        d="M12 8.7 L18.8 12.1 L12 15.5 L5.2 12.1 Z"
        fill="currentColor"
        fillOpacity="0.34"
      />
      <path
        d="M5.2 12.1 V18.1 L12 21.4 L18.8 18.1 V12.1"
        fill="currentColor"
        fillOpacity="0.16"
      />

      {/* Crisp X emblem */}
      <path d="M10.4 15.8 L13.6 18.8" strokeWidth={1.8} />
      <path d="M13.6 15.8 L10.4 18.8" strokeWidth={1.8} />
    </svg>
  );
}

/**
 * Success — Multi-faceted geometric seal with a confident checkmark.
 */
export function SuccessIcon({ className, ...props }: FolionIconProps) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.65}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      className={cn(BASE_SVG_CLASS, className)}
      {...props}
    >
      <path
        d="M12 2.7 L16.3 4.2 L19.8 7.7 L21.3 12 L19.8 16.3 L16.3 19.8 L12 21.3 L7.7 19.8 L4.2 16.3 L2.7 12 L4.2 7.7 L7.7 4.2 Z"
        fill="currentColor"
        fillOpacity="0.2"
      />
      <path
        d="M8.3 12.4 L10.8 14.9 L15.8 9.6"
        strokeWidth={2.05}
      />
    </svg>
  );
}

/**
 * Error — Chamfered octagonal signal frame with diagnostic alert pulse.
 */
export function ErrorIcon({ className, ...props }: FolionIconProps) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.65}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      className={cn(BASE_SVG_CLASS, className)}
      {...props}
    >
      <path
        d="M8 3.2 H16 L20.8 8 V16 L16 20.8 H8 L3.2 16 V8 Z"
        fill="currentColor"
        fillOpacity="0.16"
      />
      <path
        d="M4.8 12 H8.5 L10.4 8.3 L13.5 15.7 L15.4 12 H19.2"
        strokeWidth={1.85}
      />
    </svg>
  );
}

/**
 * Unsaved — Rounded document sheet paired with a live clock status indicator.
 */
export function UnsavedIcon({ className, ...props }: FolionIconProps) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.6}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      className={cn(BASE_SVG_CLASS, className)}
      {...props}
    >
      <rect
        x="4.4"
        y="3.4"
        width="12.2"
        height="15.8"
        rx="2.6"
        fill="currentColor"
        fillOpacity="0.26"
      />
      <path d="M7.6 8 H13.4" strokeWidth={1.65} />
      <path d="M7.6 11.1 H12.4" strokeWidth={1.65} />
      <path d="M7.6 14.2 H10.6" strokeWidth={1.65} />

      <circle
        cx="16.6"
        cy="16.6"
        r="4.7"
        fill="currentColor"
        fillOpacity="0.18"
        strokeWidth={1.65}
      />
      <path d="M16.6 14.3 V16.7 L18.3 17.7" strokeWidth={1.7} />
    </svg>
  );
}
