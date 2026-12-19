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
      <div className="rounded-[12px] border border-border bg-card p-3.5 space-y-2.5 min-h-[112px]">
        <div className="folio-skeleton h-3.5 w-2/3 rounded-md" />
        <div className="folio-skeleton h-3.5 w-1/2 rounded-md" />
      </div>
    ),
  }
);

export function LazyRichTextEditor(props: RichTextEditorProps) {
  return <DynamicRichTextEditor {...props} />;
}
