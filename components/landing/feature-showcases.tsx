import { FolderOpen, BookOpen, Layers, ListChecks } from "lucide-react";

const FEATURES = [
  { icon: FolderOpen, label: "Organize", title: "Find your place. Pick up where you left off.", body: "Group your materials by subject and topic, so your next study session starts with less searching.", detail: "Subjects / Topics / Study materials" },
  { icon: BookOpen, label: "Review", title: "Give your notes room to make sense.", body: "Read structured reviewers with headings, highlights, and images. Switch to focus mode when you want fewer distractions.", detail: "Clear notes. Focused reading." },
  { icon: Layers, label: "Remember", title: "Recall it before you reveal it.", body: "Flip flashcards, rate how well you remembered, and return to the cards that need more attention.", detail: "Think. Reveal. Review again." },
  { icon: ListChecks, label: "Practice", title: "Know what needs another look.", body: "Check answers as you go in Practice mode, or test yourself in Exam mode. Return to missed questions to keep improving.", detail: "Practice, check, and try again" },
];

export function EditorialFeatureShowcases() {
  return <section id="features" aria-labelledby="features-heading" className="scroll-mt-32 border-t border-[var(--landing-border)]">
    <div className="mx-auto max-w-[1180px] px-4 py-16 sm:px-6 sm:py-24 lg:px-10">
      <p className="text-xs font-semibold uppercase tracking-[0.16em] text-[var(--landing-accent-text)]">A connected study routine</p>
      <h2 id="features-heading" className="mt-4 max-w-2xl font-landing-display text-3xl font-bold leading-tight tracking-tight sm:text-4xl">Less scattered. More ready.</h2>
      <p className="mt-4 max-w-xl text-base leading-relaxed text-[var(--landing-muted)]">Move from reading to recall to practice, with your materials together in one workspace.</p>
      <div className="mt-10 grid gap-5 sm:grid-cols-2">
        {FEATURES.map(({icon: Icon, label, title, body, detail}) => <article key={label} className="flex flex-col rounded-3xl border border-[var(--landing-border)] bg-[var(--landing-surface)] p-6 sm:p-8">
          <div className="flex items-center gap-3 text-sm font-semibold text-[var(--landing-accent-text)]"><Icon className="h-5 w-5" aria-hidden="true" />{label}</div>
          <h3 className="mt-6 max-w-sm font-landing-display text-xl font-bold leading-snug tracking-tight">{title}</h3>
          <p className="mt-3 max-w-md text-sm leading-7 text-[var(--landing-muted)]">{body}</p>
          <p className="mt-6 border-t border-[var(--landing-border)] pt-4 text-xs font-medium text-[var(--landing-accent-text)]">{detail}</p>
        </article>)}
      </div>
    </div>
  </section>;
}
