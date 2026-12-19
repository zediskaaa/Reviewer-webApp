import * as React from "react";
import Link from "next/link";
import { cn } from "@/lib/utils";

export type LineArtName = "book" | "cards" | "orbit" | "quill" | "stack";

const LINE_ART: Record<LineArtName, React.ReactNode> = {
  book: (
    <>
      <path d="M100 52C78 34 46 30 16 36v112c30-6 62-2 84 16 22-18 54-22 84-16V36c-30-6-62-2-84 16Z" />
      <path d="M100 52v112M30 58c20-3 40 0 56 9M30 78c20-3 40 0 56 9M30 98c20-3 40 0 56 9M170 58c-20-3-40 0-56 9M170 78c-20-3-40 0-56 9M170 98c-20-3-40 0-56 9" />
    </>
  ),
  cards: (
    <>
      <rect x="54" y="26" width="92" height="132" rx="12" transform="rotate(-16 100 92)" />
      <rect x="54" y="26" width="92" height="132" rx="12" />
      <rect x="54" y="26" width="92" height="132" rx="12" transform="rotate(16 100 92)" />
      <circle cx="100" cy="92" r="20" />
    </>
  ),
  orbit: (
    <>
      <circle cx="100" cy="100" r="84" />
      <circle cx="100" cy="100" r="60" />
      <circle cx="100" cy="100" r="36" />
      <circle cx="100" cy="100" r="12" />
      <path d="M100 4v192M4 100h192" />
    </>
  ),
  quill: (
    <>
      <path d="M176 18C110 22 58 62 42 140c60 4 124-34 134-122Z" />
      <path d="M176 18C120 64 68 112 22 184M60 124l52 4M82 98l52 2M106 74l46-2" />
    </>
  ),
  stack: (
    <>
      <path d="m100 24 84 42-84 42-84-42 84-42Z" />
      <path d="m16 92 84 42 84-42M16 118l84 42 84-42M16 144l84 42 84-42" />
    </>
  ),
};

/** Large, faint line drawing that bleeds off a card corner. Feature cards only. */
export function LineArt({
  name,
  className,
}: {
  name: LineArtName;
  className?: string;
}) {
  return (
    <svg
      viewBox="0 0 200 200"
      fill="none"
      stroke="currentColor"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      className={cn(
        "pointer-events-none absolute -right-10 -top-10 h-52 w-52 opacity-[0.18] [&_*]:[stroke-width:1px] [&_*]:[vector-effect:non-scaling-stroke]",
        className
      )}
    >
      {LINE_ART[name]}
    </svg>
  );
}

/** Inverted cream card for the single most important action on a screen. */
export function HeroCard({
  label,
  title,
  description,
  action,
  art = "book",
  className,
}: {
  label: React.ReactNode;
  title: React.ReactNode;
  description?: React.ReactNode;
  action?: React.ReactNode;
  art?: LineArtName;
  className?: string;
}) {
  return (
    <div
      className={cn(
        "folio-hero relative flex min-h-[340px] flex-col justify-between gap-16 overflow-hidden rounded-[24px] p-7 sm:p-9 lg:min-h-[440px]",
        className
      )}
    >
      <LineArt
        name={art}
        className="-right-16 -top-16 h-72 w-72 sm:h-96 sm:w-96"
      />
      <div className="folio-label relative">{label}</div>
      <div className="relative min-w-0">
        <p className="line-clamp-3 break-words font-editorial text-[44px] leading-[1.1] tracking-[-0.02em] sm:text-[64px]">
          {title}
        </p>
        {description ? (
          <p className="mt-4 max-w-[46ch] text-[15px] leading-relaxed text-muted-foreground">
            {description}
          </p>
        ) : null}
        {action ? <div className="mt-7">{action}</div> : null}
      </div>
    </div>
  );
}

const featureCardClass =
  "group relative flex min-h-[148px] w-full flex-1 cursor-pointer items-end justify-between gap-5 overflow-hidden rounded-[24px] border border-border bg-card p-7 text-left transition-colors duration-200 ease-out hover:bg-surface-subtle focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring";

/** Secondary destination: serif title bottom-left, arrow right, faint drawing. */
export function FeatureCard({
  title,
  description,
  art,
  href,
  onClick,
  className,
}: {
  title: string;
  description?: string;
  art: LineArtName;
  href?: string;
  onClick?: () => void;
  className?: string;
}) {
  const body = (
    <>
      <LineArt name={art} />
      <span className="relative min-w-0">
        <span className="block font-editorial text-[32px] leading-[1.05] tracking-[-0.015em] text-foreground sm:text-[36px]">
          {title}
        </span>
        {description ? (
          <span className="mt-2 block text-sm leading-relaxed text-muted-foreground">
            {description}
          </span>
        ) : null}
      </span>
    </>
  );

  return href ? (
    <Link href={href} prefetch={false} className={cn(featureCardClass, className)}>
      {body}
    </Link>
  ) : (
    <button type="button" onClick={onClick} className={cn(featureCardClass, className)}>
      {body}
    </button>
  );
}
