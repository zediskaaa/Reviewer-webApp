"use client";

import dynamic from "next/dynamic";
import type { RichTextEditorProps } from "@/components/editor/rich-text-editor";

const DynamicRichTextEditor = dynamic(
  () =>
    import("@/components/editor/rich-text-editor").then(
      (mod) => mod.RichTextEditor
    ),
  {
    ssr: false,
    loading: () => (
      <div className="rounded-2xl border border-border bg-card overflow-hidden">
        <div className="h-11 border-b border-border bg-surface-subtle px-3 flex items-center gap-2">
          <div className="folio-skeleton h-6 w-20 rounded-lg" />
          <div className="folio-skeleton h-6 w-28 rounded-lg" />
          <div className="folio-skeleton h-6 w-24 rounded-lg" />
        </div>
        <div className="p-4 space-y-2.5 min-h-[180px]">
          <div className="folio-skeleton h-4 w-3/4 rounded-md" />
          <div className="folio-skeleton h-4 w-1/2 rounded-md" />
          <div className="folio-skeleton h-4 w-2/3 rounded-md" />
        </div>
      </div>
    ),
  }
);

export function LazyRichTextEditor(props: RichTextEditorProps) {
  return <DynamicRichTextEditor {...props} />;
}
