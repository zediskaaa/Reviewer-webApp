import { BookOpen, Layers, ListChecks, FolderOpen, ChevronRight } from "lucide-react";
import { BrandMark } from "@/components/ui/brand-mark";
import { DEMO_SUBJECT_PRESETS } from "@/lib/landing/demo-data";

/** Illustrative workspace using the same subjects and hierarchy as the real app. */
export function WorkspacePreview() {
  return (
    <figure className="overflow-hidden rounded-3xl border border-[var(--landing-border-strong)] bg-[var(--landing-surface)] text-left shadow-xl shadow-[var(--landing-accent-soft)]">
      <div className="flex items-center justify-between border-b border-[var(--landing-border)] px-5 py-4">
        <div className="flex items-center gap-2 text-sm font-semibold"><BrandMark size="sm" /> folionz</div>
        <span className="rounded-full bg-[var(--landing-accent-soft)] px-3 py-1 text-xs text-[var(--landing-accent-text)]">Sample workspace</span>
      </div>
      <div className="p-5 sm:p-7">
        <p className="text-xs text-[var(--landing-muted)]">Your workspace / Subjects</p>
        <h2 className="mt-2 font-landing-display text-2xl font-bold tracking-tight">A place for every subject.</h2>
        <div className="mt-5 rounded-2xl bg-[var(--landing-accent-soft)] p-5">
          <FolderOpen className="mb-4 h-6 w-6 text-[var(--landing-accent-text)]" aria-hidden="true" />
          <p className="font-semibold">{DEMO_SUBJECT_PRESETS[0].title}</p>
          <div className="mt-3 flex flex-wrap gap-2 text-xs text-[var(--landing-accent-text)]">
            {DEMO_SUBJECT_PRESETS[0].topicPreviewNames.slice(0, 3).map(topic => <span key={topic} className="rounded-lg bg-[var(--landing-surface)] px-2 py-1.5">{topic}</span>)}
          </div>
        </div>
        <div className="mt-4 divide-y divide-[var(--landing-border)]">
          {[
            { icon: BookOpen, name: "Reviewers", detail: "Connection Handshake & Flow Control" },
            { icon: Layers, name: "Flashcards", detail: "Recall the key concepts" },
            { icon: ListChecks, name: "Practice quizzes", detail: "Check your understanding" },
          ].map(({ icon: Icon, name, detail }) => <div key={name} className="flex items-center gap-3 py-4"><Icon aria-hidden="true" className="h-5 w-5 shrink-0 text-[var(--landing-accent-text)]" /><div className="min-w-0 flex-1"><p className="text-sm font-semibold">{name}</p><p className="mt-0.5 text-xs leading-relaxed text-[var(--landing-muted)]">{detail}</p></div><ChevronRight aria-hidden="true" className="h-4 w-4 text-[var(--landing-muted)]" /></div>)}
        </div>
      </div>
      <figcaption className="border-t border-[var(--landing-border)] px-5 py-3 text-xs text-[var(--landing-muted)]">Illustrative preview / Sample study content</figcaption>
    </figure>
  );
}
