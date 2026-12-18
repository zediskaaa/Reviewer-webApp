import type { AnswerRow } from "@/lib/quiz/checker";
import { cn } from "@/lib/utils";

/** Multi-part answers (matching, enumeration), one part per row. */
export function AnswerRows({
  rows,
  className,
}: {
  rows: readonly AnswerRow[];
  className?: string;
}) {
  return (
    <ul className={cn("space-y-2", className)}>
      {rows.map((row) => (
        <li
          key={row.key}
          className="rounded-[12px] border border-border bg-card px-3.5 py-2.5"
        >
          {row.label ? (
            <span className="block text-xs text-muted-foreground">{row.label}</span>
          ) : null}
          <span className="block text-sm font-medium leading-relaxed text-foreground">
            {row.text}
          </span>
        </li>
      ))}
    </ul>
  );
}
