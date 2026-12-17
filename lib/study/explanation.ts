/**
 * Removes trailing source / page references (e.g. "Source: Module 2 — Slides 4–5")
 * that older imports appended to explanations, so study screens show only the
 * explanation itself.
 */
const SOURCE_REFERENCE_PATTERN = /\s*\(?\bSources?:\s*[^\n]*\)?\s*$/i;

export function stripExplanationSource(
  explanation: string | null | undefined
): string {
  if (!explanation) return "";
  let text = explanation.trim();
  // Repeat in case several reference lines were stacked at the end.
  for (let i = 0; i < 3; i += 1) {
    const next = text.replace(SOURCE_REFERENCE_PATTERN, "").trim();
    if (next === text) break;
    text = next;
  }
  return text;
}
