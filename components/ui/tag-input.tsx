"use client";

import * as React from "react";
import { Hash, X } from "lucide-react";
import { cn } from "@/lib/utils";

interface TagInputProps {
  value: string[];
  onChange: (next: string[]) => void;
  maxTags?: number;
  placeholder?: string;
  disabled?: boolean;
  id?: string;
  className?: string;
}

export function TagInput({
  value,
  onChange,
  maxTags = 10,
  placeholder = "Add tag and press Enter...",
  disabled = false,
  id,
  className,
}: TagInputProps) {
  const [draft, setDraft] = React.useState("");

  const addTag = (raw: string) => {
    const cleaned = raw.trim().replace(/^#+/, "").replace(/\s+/g, " ").slice(0, 32);
    if (!cleaned) return;
    if (value.length >= maxTags) return;
    const exists = value.some((t) => t.toLowerCase() === cleaned.toLowerCase());
    if (exists) {
      setDraft("");
      return;
    }
    onChange([...value, cleaned]);
    setDraft("");
  };

  const removeTag = (target: string) => {
    onChange(value.filter((t) => t !== target));
  };

  return (
    <div
      className={cn(
        "flex min-w-0 max-w-full flex-wrap items-center gap-1.5 rounded-[12px] border border-input bg-card px-2.5 py-2 text-sm transition-colors focus-within:border-brand/70",
        disabled && "opacity-60 pointer-events-none",
        className
      )}
    >
      {value.map((tag) => (
        <span
          key={tag}
          className="inline-flex max-w-full items-center gap-1 rounded-full border border-border-strong px-2.5 py-0.5 text-xs font-medium text-foreground"
        >
          <Hash className="h-3 w-3 shrink-0 opacity-70" aria-hidden="true" />
          <span className="truncate">{tag}</span>
          <button
            type="button"
            onClick={() => removeTag(tag)}
            aria-label={`Remove tag ${tag}`}
            className="ml-0.5 rounded-full p-0.5 hover:bg-brand/15 transition-colors"
          >
            <X className="h-3 w-3" aria-hidden="true" />
          </button>
        </span>
      ))}

      {value.length < maxTags ? (
        <input
          id={id}
          type="text"
          value={draft}
          disabled={disabled}
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" || e.key === ",") {
              e.preventDefault();
              addTag(draft);
            } else if (e.key === "Backspace" && draft === "" && value.length > 0) {
              removeTag(value[value.length - 1]!);
            }
          }}
          onBlur={() => {
            if (draft.trim()) addTag(draft);
          }}
          placeholder={value.length === 0 ? placeholder : "Add another..."}
          maxLength={32}
          className="min-w-[96px] flex-1 bg-transparent text-xs text-foreground placeholder:text-subtle-foreground focus:outline-none"
        />
      ) : null}
    </div>
  );
}
