/**
 * Special Paper 1 and 2 questions test reasoning: they belong to no subject or
 * syllabus, so they do not show in the question bank. Nothing is deleted or
 * changed: the rows stay as they are, and setting this to false brings them back
 * (with the same line in functions/questionBankTidy/specialPapers.js).
 * Past papers, quizzes and saved tests never read this.
 */
export const SPECIAL_PAPERS_HIDDEN = true

/** Every way the subject is written, for a count. A page reads rows, so it uses isHiddenFromBank. */
export const SPECIAL_PAPER_NAMES = Object.freeze(
  ['', '1', '2'].flatMap(n => ['Special Paper', 'special-paper', 'special_paper'].map((name, i) => (n ? `${name}${[' ', '-', '_'][i]}${n}` : name))),
)

/** Is this bank row, or this subject, one the question bank does not show? */
export function isHiddenFromBank(rowOrSubject) {
  const subject = typeof rowOrSubject === 'string' ? rowOrSubject : rowOrSubject?.subject
  return SPECIAL_PAPERS_HIDDEN && /^\s*special[\s_-]*papers?(?![a-z])/i.test(String(subject || ''))
}
