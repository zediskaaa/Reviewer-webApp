import { LineArt, type LineArtName } from "@/components/ui/spotlight";
import { cn } from "@/lib/utils";

const FEATURES: ReadonlyArray<{
  art: LineArtName;
  label: string;
  title: string;
  body: string;
  detail: string;
}> = [
  { art: "stack", label: "Organize", title: "Find your place. Pick up where you left off.", body: "Group your materials by subject and topic, so your next study session starts with less searching.", detail: "Subjects / Topics / Study materials" },
  { art: "book", label: "Review", title: "Give your notes room to make sense.", body: "Read structured reviewers with headings, highlights, and images. Switch to focus mode when you want fewer distractions.", detail: "Clear notes. Focused reading." },
  { art: "cards", label: "Remember", title: "Recall it before you reveal it.", body: "Flip flashcards, rate how well you remembered, and return to the cards that need more attention.", detail: "Think. Reveal. Review again." },
  { art: "orbit", label: "Practice", title: "Know what needs another look.", body: "Check answers as you go in Practice mode, or test yourself in Exam mode. Return to missed questions to keep improving.", detail: "Practice, check, and try again" },
];

export function EditorialFeatureShowcases() {
  return (
    <section
      id="features"
      aria-labelledby="features-heading"
      className="scroll-mt-32 border-t border-[var(--landing-border)]"
    >
      <div className="mx-auto max-w-[1180px] px-4 py-16 sm:px-6 sm:py-24 lg:px-10">
        <p className="folio-label">A connected study routine</p>
        <h2
          id="features-heading"
          className="mt-5 max-w-2xl font-editorial text-[36px] font-normal leading-[1.05] tracking-[-0.015em] sm:text-[44px]"
        >
          Less scattered. <em className="text-[var(--landing-muted)]">More ready.</em>
        </h2>
        <p className="mt-4 max-w-xl text-base leading-relaxed text-[var(--landing-muted)]">
          Move from reading to recall to practice, with your materials together in one workspace.
        </p>

        {/* Alternating wide and narrow cards, never a row of equal boxes */}
        <div className="mt-12 grid gap-4 lg:grid-cols-12">
          {FEATURES.map(({ art, label, title, body, detail }, index) => (
            <article
              key={label}
              className={cn(
                "relative flex min-h-[340px] flex-col justify-between gap-16 overflow-hidden rounded-[24px] border border-[var(--landing-border)] bg-[var(--landing-surface)] p-7 sm:p-9",
                index === 0 || index === 3 ? "lg:col-span-7" : "lg:col-span-5"
              )}
            >
              <LineArt name={art} className="h-64 w-64" />
              <p className="folio-label relative">{label}</p>
              <div className="relative">
                <h3 className="max-w-[18ch] font-editorial text-[30px] font-normal leading-[1.05] tracking-[-0.015em] sm:text-[36px]">
                  {title}
                </h3>
                <p className="mt-4 max-w-[48ch] text-[15px] leading-relaxed text-[var(--landing-muted)]">
                  {body}
                </p>
                <p className="mt-5 text-sm text-[var(--landing-ink)]">{detail}</p>
              </div>
            </article>
          ))}
        </div>
      </div>
    </section>
  );
}
