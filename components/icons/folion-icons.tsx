"use client";

import * as React from "react";
import { cn } from "@/lib/utils";

export type FolionIconProps = React.SVGProps<SVGSVGElement>;

export type FolionIconComponent = React.ComponentType<FolionIconProps>;

/**
 * Calm, borderless foreground tints for Folion's duotone icon system.
 * Designed for soft visual presence on dark UI and WCAG AA clarity on light UI —
 * never boxed inside square or filled containers.
 */
export const FOLION_ICON_TONES = {
  subjects: "text-brand-text",
  reviewers: "text-indigo-600/90 dark:text-indigo-300/90",
  questions: "text-sky-600/90 dark:text-sky-300/90",
  quiz: "text-emerald-600/90 dark:text-emerald-300/90",
  flashcards: "text-violet-600/90 dark:text-violet-300/90",
  memorize: "text-brand-text",
  mistakes: "text-highlight-text",
  bookmarks: "text-fuchsia-600/90 dark:text-fuchsia-300/90",
  upload: "text-brand-text",
  edit: "text-muted-foreground",
  delete: "text-destructive-text",
  warning: "text-highlight-text",
  discard: "text-destructive-text",
  success: "text-success-text",
  error: "text-destructive-text",
  unsaved: "text-indigo-600/90 dark:text-indigo-300/90",
  info: "text-brand-text",
  neutral: "text-muted-foreground",
} as const;

export type FolionIconTone = keyof typeof FOLION_ICON_TONES;

const BASE_SVG_CLASS = "shrink-0";

const SHARED_SVG_ATTRS = {
  viewBox: "0 0 24 24",
  fill: "none",
  stroke: "currentColor",
  strokeWidth: 1.65,
  strokeLinecap: "round" as const,
  strokeLinejoin: "round" as const,
  "aria-hidden": true as const,
};

/**
 * Overview — Minimal architectural bento layout with subtle duotone accent pane.
 */
export function OverviewIcon({ className, ...props }: FolionIconProps) {
  return (
    <svg
      {...SHARED_SVG_ATTRS}
      className={cn(BASE_SVG_CLASS, className)}
      {...props}
    >
      <rect
        x="3.5"
        y="3.75"
        width="17"
        height="5.5"
        rx="2"
        fill="currentColor"
        fillOpacity="0.14"
      />
      <rect
        x="3.5"
        y="11.75"
        width="9.25"
        height="8.5"
        rx="2"
        fill="currentColor"
        fillOpacity="0.08"
      />
      <rect
        x="15.25"
        y="11.75"
        width="5.25"
        height="8.5"
        rx="2"
        fill="currentColor"
        fillOpacity="0.22"
        className="transition-transform duration-200 ease-out group-hover:translate-y-[0.5px] motion-reduce:transform-none"
      />
    </svg>
  );
}

/**
 * Subjects — Single sleek chamfered learning folio with vertical spine tint and index bars.
 */
export function SubjectsIcon({ className, ...props }: FolionIconProps) {
  return (
    <svg
      {...SHARED_SVG_ATTRS}
      className={cn(BASE_SVG_CLASS, className)}
      {...props}
    >
      {/* Subtle duotone spine band */}
      <path
        d="M5.75 4 H8.5 V20 H5.75 C4.78 20 4 19.22 4 18.25 V5.75 C4 4.78 4.78 4 5.75 4 Z"
        fill="currentColor"
        fillOpacity="0.2"
        stroke="none"
      />
      {/* Soft cover fill */}
      <path
        d="M8.5 4 H16.6 L20 7.4 V18.25 C20 19.22 19.22 20 18.25 20 H8.5 V4 Z"
        fill="currentColor"
        fillOpacity="0.09"
        stroke="none"
      />
      {/* Crisp outer silhouette with subtle futuristic top-right chamfer */}
      <path d="M5.75 4 H16.6 L20 7.4 V18.25 C20 19.22 19.22 20 18.25 20 H5.75 C4.78 20 4 19.22 4 18.25 V5.75 C4 4.78 4.78 4 5.75 4 Z" />
      {/* Spine seam */}
      <path d="M8.5 4.25 V19.75" strokeOpacity="0.55" />
      {/* Refined title index lines */}
      <path
        d="M11.75 10.25 H16.5"
        className="transition-transform duration-200 ease-out group-hover:translate-x-[0.5px] motion-reduce:transform-none"
      />
      <path d="M11.75 13.75 H14.75" strokeOpacity="0.65" />
    </svg>
  );
}

/**
 * Topic — Minimal rounded chapter node with anchor dot and note lines.
 */
export function TopicIcon({ className, ...props }: FolionIconProps) {
  return (
    <svg
      {...SHARED_SVG_ATTRS}
      className={cn(BASE_SVG_CLASS, className)}
      {...props}
    >
      <rect
        x="3.75"
        y="5.25"
        width="16.5"
        height="13.5"
        rx="3.25"
        fill="currentColor"
        fillOpacity="0.13"
      />
      <circle cx="8" cy="10.25" r="1.15" fill="currentColor" stroke="none" />
      <path d="M11.25 10.25 H16.25" />
      <path d="M7.75 14 H14.5" strokeOpacity="0.65" />
    </svg>
  );
}

/**
 * Reviewers — Single clean study sheet with folded corner accent and highlighted note strip.
 */
export function ReviewersIcon({ className, ...props }: FolionIconProps) {
  return (
    <svg
      {...SHARED_SVG_ATTRS}
      className={cn(BASE_SVG_CLASS, className)}
      {...props}
    >
      {/* Main study sheet soft duotone body */}
      <path
        d="M6.75 3.5 H14.25 L19 8.25 V18.25 C19 19.49 17.99 20.5 16.75 20.5 H6.75 C5.51 20.5 4.5 19.49 4.5 18.25 V5.75 C4.5 4.51 5.51 3.5 6.75 3.5 Z"
        fill="currentColor"
        fillOpacity="0.13"
      />
      {/* Folded corner accent */}
      <path
        d="M14.25 3.5 V7.25 C14.25 7.8 14.7 8.25 15.25 8.25 H19"
        fill="currentColor"
        fillOpacity="0.18"
        strokeOpacity="0.7"
      />
      {/* Highlight annotation strip */}
      <rect
        x="7.75"
        y="10.25"
        width="8"
        height="2.1"
        rx="1.05"
        fill="currentColor"
        fillOpacity="0.34"
        stroke="none"
        className="transition-transform duration-200 ease-out group-hover:translate-x-[0.5px] motion-reduce:transform-none"
      />
      {/* Clean text line */}
      <path d="M8 15.5 H13.5" strokeOpacity="0.8" />
    </svg>
  );
}

/**
 * Questions — Soft duotone inquiry frame with minimal side aperture marks and sculpted glyph.
 */
export function QuestionsIcon({ className, ...props }: FolionIconProps) {
  return (
    <svg
      {...SHARED_SVG_ATTRS}
      className={cn(BASE_SVG_CLASS, className)}
      {...props}
    >
      <rect
        x="4"
        y="4"
        width="16"
        height="16"
        rx="5.5"
        fill="currentColor"
        fillOpacity="0.14"
      />
      <g className="origin-center transition-transform duration-200 ease-out group-hover:-translate-y-[0.5px] motion-reduce:transform-none">
        <path d="M9.65 9.6 C9.65 8.25 10.65 7.35 12.05 7.35 C13.35 7.35 14.35 8.15 14.35 9.3 C14.35 10.35 13.55 10.9 12.75 11.45 C12.2 11.8 12 12.25 12 13.05" />
        <circle cx="12" cy="16.1" r="1.05" fill="currentColor" stroke="none" />
      </g>
    </svg>
  );
}

/**
 * Practice Quiz — Clean assessment slate with confident checkmark and progress bars.
 */
export function PracticeQuizIcon({ className, ...props }: FolionIconProps) {
  return (
    <svg
      {...SHARED_SVG_ATTRS}
      className={cn(BASE_SVG_CLASS, className)}
      {...props}
    >
      <rect
        x="4"
        y="3.75"
        width="16"
        height="16.5"
        rx="4"
        fill="currentColor"
        fillOpacity="0.13"
      />
      {/* Primary verified check */}
      <path
        d="M7.75 9.75 L9.3 11.3 L12.1 8.2"
        className="origin-center transition-transform duration-200 ease-out group-hover:scale-[1.06] motion-reduce:transform-none"
      />
      <path d="M14.25 9.75 H16.5" strokeOpacity="0.7" />
      {/* Secondary progress track */}
      <rect
        x="7.75"
        y="14.25"
        width="8.75"
        height="2"
        rx="1"
        fill="currentColor"
        fillOpacity="0.28"
        stroke="none"
      />
    </svg>
  );
}

/**
 * Flashcards — Single clean recall card with detached top horizon bar and flip-spark indicator.
 */
export function FlashcardsIcon({ className, ...props }: FolionIconProps) {
  return (
    <svg
      {...SHARED_SVG_ATTRS}
      className={cn(BASE_SVG_CLASS, className)}
      {...props}
    >
      {/* Detached deck horizon line (clean gap, zero overlap) */}
      <path
        d="M7 4.25 H17"
        strokeOpacity="0.55"
        className="transition-transform duration-200 ease-out group-hover:-translate-y-[0.7px] motion-reduce:transform-none"
      />
      {/* Primary recall card */}
      <rect
        x="3.75"
        y="7.25"
        width="16.5"
        height="12.5"
        rx="3.25"
        fill="currentColor"
        fillOpacity="0.14"
      />
      {/* Subtle lower-face duotone band */}
      <path
        d="M4.5 14 H19.5 V16.5 C19.5 17.88 18.38 19 17 19 H7 C5.62 19 4.5 17.88 4.5 16.5 V14 Z"
        fill="currentColor"
        fillOpacity="0.12"
        stroke="none"
      />
      {/* Minimal prompt line + recall spark dot */}
      <path d="M7.5 11.25 H13.5" />
      <circle
        cx="16.25"
        cy="11.25"
        r="1.1"
        fill="currentColor"
        stroke="none"
        className="transition-transform duration-200 ease-out group-hover:scale-110 motion-reduce:transform-none"
      />
    </svg>
  );
}

/**
 * Memorize — Sculpted dual-hemisphere neural recall node with subtle duotone core.
 */
export function MemorizeIcon({ className, ...props }: FolionIconProps) {
  return (
    <svg
      {...SHARED_SVG_ATTRS}
      className={cn(BASE_SVG_CLASS, className)}
      {...props}
    >
      <path
        d="M9.5 4.5 C6.8 4.5 5 6.4 5 8.8 C5 9.8 5.4 10.7 6 11.4 C5.1 12.2 4.6 13.4 4.6 14.7 C4.6 17.2 6.6 19.2 9.1 19.2 C10.4 19.2 11.4 18.7 12 17.9 C12.6 18.7 13.6 19.2 14.9 19.2 C17.4 19.2 19.4 17.2 19.4 14.7 C19.4 13.4 18.9 12.2 18 11.4 C18.6 10.7 19 9.8 19 8.8 C19 6.4 17.2 4.5 14.5 4.5 C13.4 4.5 12.5 5 12 5.8 C11.5 5 10.6 4.5 9.5 4.5 Z"
        fill="currentColor"
        fillOpacity="0.14"
      />
      <path d="M12 5.8 V17.9" strokeOpacity="0.55" />
      <path d="M8.5 9.4 C9.3 9.4 9.9 10 9.9 10.8" strokeOpacity="0.78" />
      <path d="M15.5 9.4 C14.7 9.4 14.1 10 14.1 10.8" strokeOpacity="0.78" />
      <circle cx="8.8" cy="14.5" r="1.05" fill="currentColor" stroke="none" />
      <circle cx="15.2" cy="14.5" r="1.05" fill="currentColor" stroke="none" />
    </svg>
  );
}

/**
 * Mistakes — Open circular mastery loop framing a calm correction checkmark.
 */
export function MistakesIcon({ className, ...props }: FolionIconProps) {
  return (
    <svg
      {...SHARED_SVG_ATTRS}
      className={cn(BASE_SVG_CLASS, className)}
      {...props}
    >
      <circle
        cx="12"
        cy="12.25"
        r="7.75"
        fill="currentColor"
        fillOpacity="0.13"
        stroke="none"
      />
      <g className="origin-center transition-transform duration-200 ease-out group-hover:rotate-[10deg] motion-reduce:transform-none">
        <path d="M19.35 13.65 A7.65 7.65 0 1 1 17.1 6.35" />
        <path d="M17.5 3.75 V7.1 H14.15" />
      </g>
      <path d="M9.15 12.45 L11.1 14.4 L15 10.2" />
    </svg>
  );
}

/**
 * Bookmarks — Single sculptural ribbon silhouette with refined top crease accent.
 */
export function BookmarksIcon({ className, ...props }: FolionIconProps) {
  return (
    <svg
      {...SHARED_SVG_ATTRS}
      className={cn(BASE_SVG_CLASS, className)}
      {...props}
    >
      <g className="transition-transform duration-200 ease-out group-hover:-translate-y-[0.7px] motion-reduce:transform-none">
        <path
          d="M6.25 4.75 C6.25 3.92 6.92 3.25 7.75 3.25 H16.25 C17.08 3.25 17.75 3.92 17.75 4.75 V20.45 L12 16.7 L6.25 20.45 Z"
          fill="currentColor"
          fillOpacity="0.16"
        />
        <path d="M9.5 7.75 H14.5" strokeOpacity="0.7" />
      </g>
    </svg>
  );
}

/**
 * Upload — Airy minimalist horizon cradle with rising duotone arrow.
 */
export function UploadIcon({ className, ...props }: FolionIconProps) {
  return (
    <svg
      {...SHARED_SVG_ATTRS}
      className={cn(BASE_SVG_CLASS, className)}
      {...props}
    >
      {/* Subtle duotone cradle base */}
      <path
        d="M5 15.25 H19 V17.25 C19 18.63 17.88 19.75 16.5 19.75 H7.5 C6.12 19.75 5 18.63 5 17.25 V15.25 Z"
        fill="currentColor"
        fillOpacity="0.16"
        stroke="none"
      />
      <path d="M4.75 15 V17.25 C4.75 18.63 5.87 19.75 7.25 19.75 H16.75 C18.13 19.75 19.25 18.63 19.25 17.25 V15" />
      <g className="transition-transform duration-200 ease-out group-hover:-translate-y-[1px] motion-reduce:transform-none">
        <path d="M12 14.75 V4.5" />
        <path d="M8.25 8.25 L12 4.5 L15.75 8.25" />
      </g>
    </svg>
  );
}

/**
 * Edit — Sleek precision stylus with soft duotone barrel and minimal baseline.
 */
export function EditIcon({ className, ...props }: FolionIconProps) {
  return (
    <svg
      {...SHARED_SVG_ATTRS}
      className={cn(BASE_SVG_CLASS, className)}
      {...props}
    >
      <path
        d="M15.1 4.45 L19.55 8.9 L9.35 19.1 L4.5 19.8 L5.2 14.95 L15.1 4.45 Z"
        fill="currentColor"
        fillOpacity="0.15"
      />
      <path d="M13.15 6.45 L17.55 10.85" strokeOpacity="0.6" />
      <path d="M13.75 19.75 H19.5" strokeOpacity="0.55" />
    </svg>
  );
}

/**
 * Delete — Minimal tapered vessel with floating lid bar and single clean center slot.
 */
export function DeleteIcon({ className, ...props }: FolionIconProps) {
  return (
    <svg
      {...SHARED_SVG_ATTRS}
      className={cn(BASE_SVG_CLASS, className)}
      {...props}
    >
      {/* Floating minimal lid */}
      <g className="transition-transform duration-200 ease-out group-hover:-translate-y-[0.7px] motion-reduce:transform-none">
        <path d="M4.75 7 H19.25" />
        <path d="M9.5 4.25 H14.5" strokeOpacity="0.7" />
      </g>
      {/* Tapered duotone bin body */}
      <path
        d="M6.5 7 L7.55 18.25 C7.68 19.38 8.63 20.25 9.77 20.25 H14.23 C15.37 20.25 16.32 19.38 16.45 18.25 L17.5 7"
        fill="currentColor"
        fillOpacity="0.15"
      />
      {/* Single minimal center slot */}
      <path d="M12 11 V16.25" strokeOpacity="0.65" />
    </svg>
  );
}

/**
 * Warning — Smooth super-rounded triangular shield with crisp beacon stem and dot.
 */
export function WarningIcon({ className, ...props }: FolionIconProps) {
  return (
    <svg
      {...SHARED_SVG_ATTRS}
      className={cn(BASE_SVG_CLASS, className)}
      {...props}
    >
      <path
        d="M10.42 4.65 C11.12 3.45 12.88 3.45 13.58 4.65 L20.15 15.95 C20.85 17.15 19.98 18.65 18.58 18.65 H5.42 C4.02 18.65 3.15 17.15 3.85 15.95 Z"
        fill="currentColor"
        fillOpacity="0.15"
      />
      <path d="M12 9.4 V13.1" />
      <circle cx="12" cy="15.7" r="0.95" fill="currentColor" stroke="none" />
    </svg>
  );
}

/**
 * Discard — Clean sweeping revert arc framing a soft duotone core (zero crowded layers).
 */
export function DiscardIcon({ className, ...props }: FolionIconProps) {
  return (
    <svg
      {...SHARED_SVG_ATTRS}
      className={cn(BASE_SVG_CLASS, className)}
      {...props}
    >
      <circle
        cx="12"
        cy="12.25"
        r="7.5"
        fill="currentColor"
        fillOpacity="0.13"
        stroke="none"
      />
      <path d="M7.25 8.5 H4.25 V5.5" />
      <path d="M4.8 8.3 A7.75 7.75 0 1 1 6.2 17.4" />
      <path d="M10 10.25 L14 14.25" />
      <path d="M14 10.25 L10 14.25" />
    </svg>
  );
}

/**
 * Success — Soft duotone circle with calm, optically centered checkmark.
 */
export function SuccessIcon({ className, ...props }: FolionIconProps) {
  return (
    <svg
      {...SHARED_SVG_ATTRS}
      className={cn(BASE_SVG_CLASS, className)}
      {...props}
    >
      <circle
        cx="12"
        cy="12"
        r="8.5"
        fill="currentColor"
        fillOpacity="0.15"
      />
      <path d="M8.5 12.25 L10.85 14.6 L15.75 9.5" />
    </svg>
  );
}

/**
 * Error — Chamfered squircle frame with crisp minimal cross.
 */
export function ErrorIcon({ className, ...props }: FolionIconProps) {
  return (
    <svg
      {...SHARED_SVG_ATTRS}
      className={cn(BASE_SVG_CLASS, className)}
      {...props}
    >
      <path
        d="M8.25 3.75 H15.75 L20.25 8.25 V15.75 L15.75 20.25 H8.25 L3.75 15.75 V8.25 Z"
        fill="currentColor"
        fillOpacity="0.15"
      />
      <path d="M9.5 9.5 L14.5 14.5" />
      <path d="M14.5 9.5 L9.5 14.5" />
    </svg>
  );
}

/**
 * Unsaved — Minimalist open clock ring with soft duotone face and live dot.
 */
export function UnsavedIcon({ className, ...props }: FolionIconProps) {
  return (
    <svg
      {...SHARED_SVG_ATTRS}
      className={cn(BASE_SVG_CLASS, className)}
      {...props}
    >
      <circle
        cx="12"
        cy="12"
        r="8.25"
        fill="currentColor"
        fillOpacity="0.14"
        stroke="none"
      />
      <path d="M20.2 11.2 A8.25 8.25 0 1 1 13.2 3.85" />
      <circle cx="17.75" cy="6.25" r="1.45" fill="currentColor" stroke="none" />
      <path d="M12 8 V12.2 L14.75 13.75" />
    </svg>
  );
}

/**
 * Info — Soft duotone circle with minimal stem and floating dot.
 */
export function InfoIcon({ className, ...props }: FolionIconProps) {
  return (
    <svg
      {...SHARED_SVG_ATTRS}
      className={cn(BASE_SVG_CLASS, className)}
      {...props}
    >
      <circle
        cx="12"
        cy="12"
        r="8.5"
        fill="currentColor"
        fillOpacity="0.14"
      />
      <path d="M12 11.25 V15.75" />
      <circle cx="12" cy="8.35" r="0.95" fill="currentColor" stroke="none" />
    </svg>
  );
}

/**
 * Settings — Modern minimalist precision sliders (clean alternative to busy gear teeth).
 */
export function SettingsIcon({ className, ...props }: FolionIconProps) {
  return (
    <svg
      {...SHARED_SVG_ATTRS}
      className={cn(BASE_SVG_CLASS, className)}
      {...props}
    >
      <path d="M4.25 8 H8.25" strokeOpacity="0.7" />
      <path d="M13.25 8 H19.75" strokeOpacity="0.7" />
      <circle
        cx="10.75"
        cy="8"
        r="2.5"
        fill="currentColor"
        fillOpacity="0.18"
        className="transition-transform duration-200 ease-out group-hover:translate-x-[0.8px] motion-reduce:transform-none"
      />
      <path d="M4.25 16 H11.25" strokeOpacity="0.7" />
      <path d="M16.25 16 H19.75" strokeOpacity="0.7" />
      <circle
        cx="13.75"
        cy="16"
        r="2.5"
        fill="currentColor"
        fillOpacity="0.18"
        className="transition-transform duration-200 ease-out group-hover:-translate-x-[0.8px] motion-reduce:transform-none"
      />
    </svg>
  );
}

/**
 * Admin — Sculpted geometric shield with subtle center meridian.
 */
export function AdminIcon({ className, ...props }: FolionIconProps) {
  return (
    <svg
      {...SHARED_SVG_ATTRS}
      className={cn(BASE_SVG_CLASS, className)}
      {...props}
    >
      <path
        d="M12 3.25 L19 6.2 V11.4 C19 15.85 16.05 19.3 12 20.75 C7.95 19.3 5 15.85 5 11.4 V6.2 Z"
        fill="currentColor"
        fillOpacity="0.15"
      />
      <path d="M12 8.25 V14.75" strokeOpacity="0.65" />
    </svg>
  );
}

/**
 * Logout — Minimal open portal bracket with smooth exiting arrow.
 */
export function LogoutIcon({ className, ...props }: FolionIconProps) {
  return (
    <svg
      {...SHARED_SVG_ATTRS}
      className={cn(BASE_SVG_CLASS, className)}
      {...props}
    >
      <path
        d="M10.25 4.25 H7 C5.62 4.25 4.5 5.37 4.5 6.75 V17.25 C4.5 18.63 5.62 19.75 7 19.75 H10.25"
        fill="currentColor"
        fillOpacity="0.11"
      />
      <g className="transition-transform duration-200 ease-out group-hover:translate-x-[0.8px] motion-reduce:transform-none">
        <path d="M10.5 12 H19.25" />
        <path d="M16 8.5 L19.5 12 L16 15.5" />
      </g>
    </svg>
  );
}

/**
 * Search — Precision lens with soft duotone glass fill and clean handle.
 */
export function SearchIcon({ className, ...props }: FolionIconProps) {
  return (
    <svg
      {...SHARED_SVG_ATTRS}
      className={cn(BASE_SVG_CLASS, className)}
      {...props}
    >
      <circle
        cx="10.75"
        cy="10.75"
        r="6.5"
        fill="currentColor"
        fillOpacity="0.13"
      />
      <path d="M15.65 15.65 L19.75 19.75" />
    </svg>
  );
}

/**
 * Sound — Balanced acoustic bars with subtle duotone center capsule.
 */
export function SoundIcon({ className, ...props }: FolionIconProps) {
  return (
    <svg
      {...SHARED_SVG_ATTRS}
      className={cn(BASE_SVG_CLASS, className)}
      {...props}
    >
      <rect
        x="8.25"
        y="5"
        width="3"
        height="14"
        rx="1.5"
        fill="currentColor"
        fillOpacity="0.2"
      />
      <path d="M4.5 9.5 V14.5" strokeOpacity="0.7" />
      <path d="M15.25 7.25 V16.75" />
      <path d="M19.25 10 V14" strokeOpacity="0.7" />
    </svg>
  );
}

/**
 * Mail — Sleek rounded envelope with soft duotone body and clean curved flap.
 */
export function MailIcon({ className, ...props }: FolionIconProps) {
  return (
    <svg
      {...SHARED_SVG_ATTRS}
      className={cn(BASE_SVG_CLASS, className)}
      {...props}
    >
      <rect
        x="3.75"
        y="5.5"
        width="16.5"
        height="13"
        rx="3"
        fill="currentColor"
        fillOpacity="0.14"
      />
      <path d="M5.25 7.5 L11.15 12.1 C11.65 12.5 12.35 12.5 12.85 12.1 L18.75 7.5" />
    </svg>
  );
}

/**
 * Offline — Clean signal arcs with soft duotone base node and subtle break line.
 */
export function OfflineIcon({ className, ...props }: FolionIconProps) {
  return (
    <svg
      {...SHARED_SVG_ATTRS}
      className={cn(BASE_SVG_CLASS, className)}
      {...props}
    >
      <circle
        cx="12"
        cy="17.25"
        r="2.25"
        fill="currentColor"
        fillOpacity="0.22"
        stroke="none"
      />
      <circle cx="12" cy="17.25" r="1.15" fill="currentColor" stroke="none" />
      <path d="M8.5 13.75 A5 5 0 0 1 15.5 13.75" strokeOpacity="0.75" />
      <path d="M5 10.5 A9.5 9.5 0 0 1 19 10.5" strokeOpacity="0.45" />
      <path d="M4.75 4.75 L19.25 19.25" />
    </svg>
  );
}

/**
 * Users — Clean minimalist account figure with soft duotone torso fill.
 */
export function UsersIcon({ className, ...props }: FolionIconProps) {
  return (
    <svg
      {...SHARED_SVG_ATTRS}
      className={cn(BASE_SVG_CLASS, className)}
      {...props}
    >
      <circle
        cx="10.25"
        cy="8.25"
        r="3.25"
        fill="currentColor"
        fillOpacity="0.16"
      />
      <path
        d="M4.25 19 C4.25 15.85 6.85 14 10.25 14 C13.65 14 16.25 15.85 16.25 19"
        fill="currentColor"
        fillOpacity="0.13"
      />
      <path d="M16.5 6.75 A2.5 2.5 0 0 1 16.5 11.25" strokeOpacity="0.6" />
      <path d="M18.25 14.75 C19.55 15.35 20.25 16.75 20.25 18.75" strokeOpacity="0.6" />
    </svg>
  );
}

/**
 * Key — Sculpted minimalist security key with soft duotone head.
 */
export function KeyIcon({ className, ...props }: FolionIconProps) {
  return (
    <svg
      {...SHARED_SVG_ATTRS}
      className={cn(BASE_SVG_CLASS, className)}
      {...props}
    >
      <circle
        cx="8.25"
        cy="12"
        r="4"
        fill="currentColor"
        fillOpacity="0.16"
      />
      <path d="M12.25 12 H19.75" />
      <path d="M16.75 12 V15" />
      <path d="M19.75 12 V14.25" />
    </svg>
  );
}

/**
 * LegalDocument — Minimalist architectural folio with subtle clause lines and soft corner seal.
 */
export function LegalDocumentIcon({ className, ...props }: FolionIconProps) {
  return (
    <svg
      {...SHARED_SVG_ATTRS}
      className={cn(BASE_SVG_CLASS, className)}
      {...props}
    >
      <path
        d="M6.75 3.5 H14.5 L19 8 V18.25 C19 19.49 17.99 20.5 16.75 20.5 H6.75 C5.51 20.5 4.5 19.49 4.5 18.25 V5.75 C4.5 4.51 5.51 3.5 6.75 3.5 Z"
        fill="currentColor"
        fillOpacity="0.14"
      />
      <path d="M8 9.25 H13.5" />
      <path d="M8 12.75 H15.5" strokeOpacity="0.72" />
      <path d="M8 16.25 L9.5 17.5 L12.25 14.75" />
    </svg>
  );
}

/**
 * PrivacyDoc — Sleek rounded privacy aperture with soft duotone lock core (borderless, non-shield).
 */
export function PrivacyDocIcon({ className, ...props }: FolionIconProps) {
  return (
    <svg
      {...SHARED_SVG_ATTRS}
      className={cn(BASE_SVG_CLASS, className)}
      {...props}
    >
      <rect
        x="4.5"
        y="9.75"
        width="15"
        height="10.5"
        rx="3.5"
        fill="currentColor"
        fillOpacity="0.15"
      />
      <path d="M8.5 9.75 V7.25 C8.5 5.32 10.07 3.75 12 3.75 C13.93 3.75 15.5 5.32 15.5 7.25 V9.75" />
      <circle cx="12" cy="14.4" r="1.25" fill="currentColor" stroke="none" />
      <path d="M12 15.65 V17.25" strokeOpacity="0.75" />
    </svg>
  );
}

/**
 * More — Precision three-dot horizontal constellation with subtle duotone aura halos.
 */
export function MoreIcon({ className, ...props }: FolionIconProps) {
  return (
    <svg
      {...SHARED_SVG_ATTRS}
      className={cn(BASE_SVG_CLASS, className)}
      {...props}
    >
      {/* Subtle duotone halo behind center node */}
      <circle
        cx="12"
        cy="12"
        r="3.2"
        fill="currentColor"
        fillOpacity="0.16"
        stroke="none"
      />
      <circle
        cx="5.75"
        cy="12"
        r="1.45"
        fill="currentColor"
        fillOpacity="0.75"
        stroke="none"
        className="transition-transform duration-200 ease-out group-hover:-translate-x-[0.5px] motion-reduce:transform-none"
      />
      <circle
        cx="12"
        cy="12"
        r="1.55"
        fill="currentColor"
        stroke="none"
      />
      <circle
        cx="18.25"
        cy="12"
        r="1.45"
        fill="currentColor"
        fillOpacity="0.75"
        stroke="none"
        className="transition-transform duration-200 ease-out group-hover:translate-x-[0.5px] motion-reduce:transform-none"
      />
    </svg>
  );
}

/**
 * ClozeEyeOff — Borderless duotone concealed-term icon for instant Cloze creation.
 */
export function ClozeEyeOffIcon({ className, ...props }: FolionIconProps) {
  return (
    <svg
      {...SHARED_SVG_ATTRS}
      className={cn(BASE_SVG_CLASS, className)}
      {...props}
    >
      <path
        d="M3.5 12 C5.6 8.35 8.55 6.75 12 6.75 C15.45 6.75 18.4 8.35 20.5 12 C18.4 15.65 15.45 17.25 12 17.25 C8.55 17.25 5.6 15.65 3.5 12 Z"
        fill="currentColor"
        fillOpacity="0.14"
        stroke="none"
      />
      <path d="M9.85 9.85 A3 3 0 0 0 14.15 14.15" />
      <path d="M10.7 6.9 C11.12 6.8 11.55 6.75 12 6.75 C15.45 6.75 18.4 8.35 20.5 12 C19.72 13.35 18.75 14.48 17.6 15.32" />
      <path d="M6.4 8.68 C5.25 9.52 4.28 10.65 3.5 12 C5.6 15.65 8.55 17.25 12 17.25 C12.88 17.25 13.73 17.13 14.54 16.9" />
      <path d="M4.25 4.25 L19.75 19.75" />
    </svg>
  );
}

/**
 * FormatBold — Sculpted borderless duotone Bold glyph.
 */
export function FormatBoldIcon({ className, ...props }: FolionIconProps) {
  return (
    <svg
      {...SHARED_SVG_ATTRS}
      strokeWidth={1.85}
      className={cn(BASE_SVG_CLASS, className)}
      {...props}
    >
      <path
        d="M7 5 H13 C15.05 5 16.5 6.35 16.5 8.25 C16.5 9.7 15.6 10.85 14.35 11.35 C15.95 11.8 17.25 13.15 17.25 14.95 C17.25 17.25 15.55 19 13.25 19 H7 V5 Z"
        fill="currentColor"
        fillOpacity="0.13"
        stroke="none"
      />
      <path d="M7 12 H13.5 C15.55 12 17 13.45 17 15.5 C17 17.45 15.55 19 13.5 19 H7 V5 H12.75 C14.65 5 16.1 6.4 16.1 8.4 C16.1 10.35 14.65 12 12.75 12" />
    </svg>
  );
}

/**
 * FormatItalic — Minimal angled borderless duotone Italic glyph.
 */
export function FormatItalicIcon({ className, ...props }: FolionIconProps) {
  return (
    <svg
      {...SHARED_SVG_ATTRS}
      strokeWidth={1.75}
      className={cn(BASE_SVG_CLASS, className)}
      {...props}
    >
      <path
        d="M11.75 5 H16.5 L12.25 19 H7.5 L11.75 5 Z"
        fill="currentColor"
        fillOpacity="0.12"
        stroke="none"
      />
      <path d="M10.25 5 H17.5" />
      <path d="M6.5 19 H13.75" />
      <path d="M14.1 5 L9.9 19" />
    </svg>
  );
}

/**
 * FormatUnderline — Balanced borderless duotone Underline glyph with soft baseline bar.
 */
export function FormatUnderlineIcon({ className, ...props }: FolionIconProps) {
  return (
    <svg
      {...SHARED_SVG_ATTRS}
      strokeWidth={1.75}
      className={cn(BASE_SVG_CLASS, className)}
      {...props}
    >
      <rect
        x="6"
        y="17.75"
        width="12"
        height="2.2"
        rx="1.1"
        fill="currentColor"
        fillOpacity="0.28"
        stroke="none"
      />
      <path d="M7.25 5 V10.75 C7.25 13.5 9.35 15.5 12 15.5 C14.65 15.5 16.75 13.5 16.75 10.75 V5" />
      <path d="M6 19 H18" />
    </svg>
  );
}

/**
 * FormatStrike — Crisp borderless duotone Strikethrough glyph.
 */
export function FormatStrikeIcon({ className, ...props }: FolionIconProps) {
  return (
    <svg
      {...SHARED_SVG_ATTRS}
      strokeWidth={1.7}
      className={cn(BASE_SVG_CLASS, className)}
      {...props}
    >
      <rect
        x="4.25"
        y="10.9"
        width="15.5"
        height="2.2"
        rx="1.1"
        fill="currentColor"
        fillOpacity="0.18"
        stroke="none"
      />
      <path d="M16 7.5 C15.3 6 13.85 5.25 12 5.25 C9.75 5.25 8.15 6.45 8.15 8.25 C8.15 9.4 8.75 10.25 10.1 10.8" />
      <path d="M14.2 13.25 C15.4 13.85 16 14.65 16 15.75 C16 17.55 14.35 18.75 12 18.75 C10 18.75 8.5 17.95 7.85 16.45" />
      <path d="M4.5 12 H19.5" />
    </svg>
  );
}

/**
 * FormatHighlight — Sleek borderless duotone highlighter nib.
 */
export function FormatHighlightIcon({ className, ...props }: FolionIconProps) {
  return (
    <svg
      {...SHARED_SVG_ATTRS}
      className={cn(BASE_SVG_CLASS, className)}
      {...props}
    >
      <path
        d="M15.4 4.5 L19.5 8.6 L11.4 16.7 L6.5 17.5 L7.3 12.6 L15.4 4.5 Z"
        fill="currentColor"
        fillOpacity="0.16"
      />
      <path d="M12.75 7.15 L16.85 11.25" strokeOpacity="0.7" />
      <path d="M4.5 19.75 H19.5" strokeOpacity="0.75" />
    </svg>
  );
}

/**
 * FormatTextColor — Sculpted borderless duotone text color glyph.
 */
export function FormatTextColorIcon({ className, ...props }: FolionIconProps) {
  return (
    <svg
      {...SHARED_SVG_ATTRS}
      className={cn(BASE_SVG_CLASS, className)}
      {...props}
    >
      <path
        d="M12 4.75 L16.75 16.25 H7.25 L12 4.75 Z"
        fill="currentColor"
        fillOpacity="0.12"
        stroke="none"
      />
      <path d="M6.75 16.25 L12 4.75 L17.25 16.25" />
      <path d="M8.85 12.25 H15.15" />
      <rect
        x="5"
        y="18.25"
        width="14"
        height="2.25"
        rx="1.125"
        fill="currentColor"
        fillOpacity="0.35"
        stroke="none"
      />
    </svg>
  );
}

/**
 * FormatSubscript — Minimal borderless duotone subscript glyph.
 */
export function FormatSubscriptIcon({ className, ...props }: FolionIconProps) {
  return (
    <svg
      {...SHARED_SVG_ATTRS}
      className={cn(BASE_SVG_CLASS, className)}
      {...props}
    >
      <circle
        cx="17.2"
        cy="16.4"
        r="2.8"
        fill="currentColor"
        fillOpacity="0.16"
        stroke="none"
      />
      <path d="M5 7 L12 15.5" />
      <path d="M12 7 L5 15.5" />
      <path d="M15.2 14.9 C15.55 14.15 16.3 13.75 17.2 13.75 C18.25 13.75 19 14.4 19 15.25 C19 16.15 18.2 16.75 16.95 17.45 L15.2 18.5 H19.2" />
    </svg>
  );
}

/**
 * FormatSuperscript — Minimal borderless duotone superscript glyph.
 */
export function FormatSuperscriptIcon({ className, ...props }: FolionIconProps) {
  return (
    <svg
      {...SHARED_SVG_ATTRS}
      className={cn(BASE_SVG_CLASS, className)}
      {...props}
    >
      <circle
        cx="17.2"
        cy="7.8"
        r="2.8"
        fill="currentColor"
        fillOpacity="0.16"
        stroke="none"
      />
      <path d="M5 9.5 L12 18" />
      <path d="M12 9.5 L5 18" />
      <path d="M15.2 6.3 C15.55 5.55 16.3 5.15 17.2 5.15 C18.25 5.15 19 5.8 19 6.65 C19 7.55 18.2 8.15 16.95 8.85 L15.2 9.9 H19.2" />
    </svg>
  );
}

/**
 * FormatCode — Minimalist borderless duotone inline code chevrons.
 */
export function FormatCodeIcon({ className, ...props }: FolionIconProps) {
  return (
    <svg
      {...SHARED_SVG_ATTRS}
      className={cn(BASE_SVG_CLASS, className)}
      {...props}
    >
      <rect
        x="4"
        y="6.25"
        width="16"
        height="11.5"
        rx="4"
        fill="currentColor"
        fillOpacity="0.1"
        stroke="none"
      />
      <path d="M8.5 8.25 L4.75 12 L8.5 15.75" />
      <path d="M15.5 8.25 L19.25 12 L15.5 15.75" />
      <path d="M13.25 7.25 L10.75 16.75" strokeOpacity="0.7" />
    </svg>
  );
}

/**
 * FormatLink — Clean borderless duotone interlocking link glyph.
 */
export function FormatLinkIcon({ className, ...props }: FolionIconProps) {
  return (
    <svg
      {...SHARED_SVG_ATTRS}
      className={cn(BASE_SVG_CLASS, className)}
      {...props}
    >
      <circle
        cx="12"
        cy="12"
        r="3.25"
        fill="currentColor"
        fillOpacity="0.15"
        stroke="none"
      />
      <path d="M9.5 15.5 H7.75 C5.68 15.5 4 13.82 4 11.75 C4 9.68 5.68 8 7.75 8 H9.5" />
      <path d="M14.5 8 H16.25 C18.32 8 20 9.68 20 11.75 C20 13.82 18.32 15.5 16.25 15.5 H14.5" />
      <path d="M8.75 11.75 H15.25" />
    </svg>
  );
}

/**
 * FormatClear — Clean borderless duotone remove-formatting glyph.
 */
export function FormatClearIcon({ className, ...props }: FolionIconProps) {
  return (
    <svg
      {...SHARED_SVG_ATTRS}
      className={cn(BASE_SVG_CLASS, className)}
      {...props}
    >
      <path
        d="M5.5 5.5 H18.5 V8.5 H13.4 L11.4 18.5 H8.9 L10.9 8.5 H5.5 V5.5 Z"
        fill="currentColor"
        fillOpacity="0.12"
        stroke="none"
      />
      <path d="M5.5 5.5 H18.5" />
      <path d="M12.25 5.5 L10.75 12" />
      <path d="M9.75 16.25 L9.25 18.5" />
      <path d="M4.5 4.5 L19.5 19.5" />
    </svg>
  );
}

/**
 * ClipboardCopy — Minimal borderless duotone copy glyph.
 */
export function ClipboardCopyIcon({ className, ...props }: FolionIconProps) {
  return (
    <svg
      {...SHARED_SVG_ATTRS}
      className={cn(BASE_SVG_CLASS, className)}
      {...props}
    >
      <rect
        x="8.5"
        y="8.25"
        width="11"
        height="11.5"
        rx="2.75"
        fill="currentColor"
        fillOpacity="0.15"
      />
      <path
        d="M6.25 15.5 C5.15 15.5 4.5 14.85 4.5 13.75 V6.75 C4.5 5.45 5.45 4.5 6.75 4.5 H13.75 C14.85 4.5 15.5 5.15 15.5 6.25"
        strokeOpacity="0.72"
      />
    </svg>
  );
}

/**
 * ClipboardCut — Minimal borderless duotone scissors cut glyph.
 */
export function ClipboardCutIcon({ className, ...props }: FolionIconProps) {
  return (
    <svg
      {...SHARED_SVG_ATTRS}
      className={cn(BASE_SVG_CLASS, className)}
      {...props}
    >
      <circle
        cx="7"
        cy="7.25"
        r="2.5"
        fill="currentColor"
        fillOpacity="0.16"
      />
      <circle
        cx="7"
        cy="16.75"
        r="2.5"
        fill="currentColor"
        fillOpacity="0.16"
      />
      <path d="M9 8.75 L19.25 15.5" />
      <path d="M9 15.25 L19.25 8.5" />
    </svg>
  );
}

/**
 * ClipboardPaste — Minimal borderless duotone clipboard paste glyph.
 */
export function ClipboardPasteIcon({ className, ...props }: FolionIconProps) {
  return (
    <svg
      {...SHARED_SVG_ATTRS}
      className={cn(BASE_SVG_CLASS, className)}
      {...props}
    >
      <rect
        x="5.25"
        y="6.25"
        width="13.5"
        height="14"
        rx="3"
        fill="currentColor"
        fillOpacity="0.14"
      />
      <rect
        x="8.75"
        y="3.75"
        width="6.5"
        height="3.5"
        rx="1.5"
        fill="currentColor"
        fillOpacity="0.24"
      />
      <path d="M9 12.25 H15" strokeOpacity="0.75" />
      <path d="M9 15.5 H13.25" strokeOpacity="0.65" />
    </svg>
  );
}

/**
 * RotationRandom — Crisp borderless duotone shuffle paths for Randomized question rotation.
 */
export function RotationRandomIcon({ className, ...props }: FolionIconProps) {
  return (
    <svg
      {...SHARED_SVG_ATTRS}
      className={cn(BASE_SVG_CLASS, className)}
      {...props}
    >
      <circle
        cx="12"
        cy="12"
        r="4.25"
        fill="currentColor"
        fillOpacity="0.14"
        stroke="none"
      />
      <path d="M4.25 7.5 H7.4 C9.1 7.5 10.2 8.7 11.4 10.5 L12.6 13.5 C13.8 15.3 14.9 16.5 16.6 16.5 H19.5" />
      <path d="M17.25 14.25 L19.75 16.5 L17.25 18.75" />
      <path d="M4.25 16.5 H7.4 C9.1 16.5 10.2 15.3 11.4 13.5 L12.6 10.5 C13.8 8.7 14.9 7.5 16.6 7.5 H19.5" />
      <path d="M17.25 5.25 L19.75 7.5 L17.25 9.75" />
    </svg>
  );
}

/**
 * RotationUnseen — Stacked fresh study deck with illuminated top card for Unseen first rotation.
 */
export function RotationUnseenIcon({ className, ...props }: FolionIconProps) {
  return (
    <svg
      {...SHARED_SVG_ATTRS}
      className={cn(BASE_SVG_CLASS, className)}
      {...props}
    >
      <path d="M7 5.25 H17" strokeOpacity="0.45" />
      <path d="M5.5 8.5 H18.5" strokeOpacity="0.72" />
      <rect
        x="4"
        y="11.5"
        width="16"
        height="7.5"
        rx="2.75"
        fill="currentColor"
        fillOpacity="0.18"
      />
      <path d="M8.5 15.25 H15.5" />
    </svg>
  );
}

/**
 * RotationBalanced — Segmented coverage ring with duotone wedge for Balanced coverage rotation.
 */
export function RotationBalancedIcon({ className, ...props }: FolionIconProps) {
  return (
    <svg
      {...SHARED_SVG_ATTRS}
      className={cn(BASE_SVG_CLASS, className)}
      {...props}
    >
      <path
        d="M12 4 A8 8 0 0 1 20 12 H12 Z"
        fill="currentColor"
        fillOpacity="0.22"
        stroke="none"
      />
      <circle
        cx="12"
        cy="12"
        r="8"
        fill="currentColor"
        fillOpacity="0.09"
      />
      <path d="M12 4 V12 H20" />
    </svg>
  );
}
