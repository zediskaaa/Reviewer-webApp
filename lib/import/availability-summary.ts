/** Quiz-ready items can also be used in Flashcards and Memorize. */
export function formatImportAvailability(
  quizCount: number,
  flashcardCount: number
): string {
  if (quizCount > 0 && quizCount === flashcardCount) {
    return `${flashcardCount} available for Quiz, Exam, Flashcards & Memorize`;
  }

  const flashcards = `${flashcardCount} available for Flashcards & Memorize`;
  return quizCount > 0
    ? `${flashcards}; ${quizCount} also available for Quiz & Exam`
    : flashcards;
}
